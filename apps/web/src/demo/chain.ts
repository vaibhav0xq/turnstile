// A one-node chain in memory: ethereumjs' EVM, one block per transaction, no peers and no network. It runs the
// deployed TurnstileFactory / TurnstileEvent bytecode, so every rule a visitor meets (price, resale cap, door
// key, one check-in per seat) is enforced by the contracts and not by the page.
import { Common, Hardfork, Mainnet } from "@ethereumjs/common";
import { createEVM, type EVM } from "@ethereumjs/evm";
import { SimpleStateManager } from "@ethereumjs/statemanager";
import { Account, Address as EthAddress } from "@ethereumjs/util";
import {
  type Address,
  bytesToHex,
  concatHex,
  getAddress,
  type Hex,
  hexToBytes,
  keccak256,
  numberToHex,
  pad,
} from "viem";
import { GAS_PRICE } from "./constants.ts";

export interface TxInput {
  from: Address;
  to: Address | null;
  value: bigint;
  data: Hex;
  gas: bigint;
  /** Unix seconds. Blocks never go back in time: an earlier stamp is lifted to the previous block's. */
  timestamp: number;
  /** Hash of the signed transaction; calls the demo makes itself get one derived from their content. */
  hash?: Hex;
}

export interface Log {
  address: Address;
  topics: Hex[];
  data: Hex;
}

export interface Receipt {
  hash: Hex;
  blockNumber: number;
  timestamp: number;
  from: Address;
  to: Address | null;
  created: Address | null;
  success: boolean;
  gasUsed: bigint;
  revertData: Hex;
  logs: Array<Log & { logIndex: number }>;
}

export interface CallInput {
  from?: Address;
  to: Address;
  data: Hex;
  value?: bigint;
  gas?: bigint;
}

export interface CallResult {
  success: boolean;
  data: Hex;
  gasUsed: bigint;
}

const BLOCK_GAS = 30_000_000n;

const eth = (address: Address) => new EthAddress(hexToBytes(address));

/** 21 000 plus calldata: 16 gas a byte, 4 for a zero one. */
export function intrinsicGas(data: Hex): bigint {
  let gas = 21_000n;
  for (const byte of hexToBytes(data)) gas += byte === 0 ? 4n : 16n;
  return gas;
}

export class DemoChain {
  readonly receipts = new Map<Hex, Receipt>();
  private readonly evm: EVM;
  private readonly state: SimpleStateManager;
  private head = 0;
  private headTime = 0;

  private constructor(evm: EVM, state: SimpleStateManager) {
    this.evm = evm;
    this.state = state;
  }

  static async create(chainId: number): Promise<DemoChain> {
    const common = new Common({ chain: { ...Mainnet, chainId }, hardfork: Hardfork.Prague });
    const state = new SimpleStateManager({ common });
    return new DemoChain(await createEVM({ common, stateManager: state }), state);
  }

  get blockNumber(): number {
    return this.head;
  }

  get blockTime(): number {
    return this.headTime;
  }

  async balanceOf(address: Address): Promise<bigint> {
    return (await this.state.getAccount(eth(address)))?.balance ?? 0n;
  }

  async nonceOf(address: Address): Promise<number> {
    return Number((await this.state.getAccount(eth(address)))?.nonce ?? 0n);
  }

  async codeAt(address: Address): Promise<Hex> {
    return bytesToHex(await this.state.getCode(eth(address)));
  }

  /** Genesis allocation. */
  async fund(address: Address, balance: bigint): Promise<void> {
    const account = (await this.state.getAccount(eth(address))) ?? new Account();
    account.balance = balance;
    await this.state.putAccount(eth(address), account);
  }

  /** Runs a transaction in a block of its own and keeps the receipt. Signatures are the caller's business. */
  async mine(tx: TxInput): Promise<Receipt> {
    const blockNumber = this.head + 1;
    const timestamp = Math.max(this.headTime, tx.timestamp);
    const intrinsic = intrinsicGas(tx.data);
    if (tx.gas < intrinsic) throw new Error("intrinsic gas too low");
    const result = await this.run({ ...tx, gas: tx.gas - intrinsic }, blockNumber, timestamp);
    const spent = result.execResult.executionGasUsed;
    const refund = result.execResult.gasRefund ?? 0n;
    const gross = intrinsic + spent;
    const gasUsed = gross - (refund < gross / 5n ? refund : gross / 5n);
    const payer = await this.state.getAccount(eth(tx.from));
    if (payer) {
      const fee = gasUsed * GAS_PRICE;
      payer.balance = payer.balance > fee ? payer.balance - fee : 0n;
      await this.state.putAccount(eth(tx.from), payer);
    }
    await this.settle();
    this.head = blockNumber;
    this.headTime = timestamp;
    const success = result.execResult.exceptionError === undefined;
    const receipt: Receipt = {
      hash: tx.hash ?? internalHash(tx, blockNumber, timestamp),
      blockNumber,
      timestamp,
      from: getAddress(tx.from),
      to: tx.to ? getAddress(tx.to) : null,
      created: result.createdAddress ? getAddress(result.createdAddress.toString()) : null,
      success,
      gasUsed,
      revertData: success ? "0x" : bytesToHex(result.execResult.returnValue),
      logs: (result.execResult.logs ?? []).map(([address, topics, data], logIndex) => ({
        address: getAddress(bytesToHex(address)),
        topics: topics.map((topic) => bytesToHex(topic)),
        data: bytesToHex(data),
        logIndex,
      })),
    };
    this.receipts.set(receipt.hash, receipt);
    return receipt;
  }

  /** `eth_call`: runs against the head and leaves no trace. */
  async call(input: CallInput, nowSeconds: number): Promise<CallResult> {
    await this.evm.journal.checkpoint();
    try {
      const result = await this.run(
        {
          from: input.from ?? "0x0000000000000000000000000000000000000000",
          to: input.to,
          data: input.data,
          value: input.value ?? 0n,
          gas: input.gas ?? BLOCK_GAS,
        },
        this.head + 1,
        Math.max(this.headTime, nowSeconds),
        true,
      );
      return {
        success: result.execResult.exceptionError === undefined,
        data: bytesToHex(result.execResult.returnValue),
        gasUsed: result.execResult.executionGasUsed + intrinsicGas(input.data),
      };
    } finally {
      await this.evm.journal.revert();
      await this.settle();
    }
  }

  private run(
    tx: Pick<TxInput, "from" | "to" | "data" | "value" | "gas">,
    blockNumber: number,
    timestamp: number,
    skipBalance = false,
  ) {
    return this.evm.runCall({
      block: {
        header: {
          number: BigInt(blockNumber),
          timestamp: BigInt(timestamp),
          coinbase: eth("0x0000000000000000000000000000000000000000"),
          difficulty: 0n,
          prevRandao: new Uint8Array(32),
          gasLimit: BLOCK_GAS,
          baseFeePerGas: GAS_PRICE,
          slotNumber: 0n,
          getBlobGasPrice: () => 1n,
        },
      },
      caller: eth(tx.from),
      ...(tx.to ? { to: eth(tx.to) } : {}),
      data: hexToBytes(tx.data),
      value: tx.value,
      gasLimit: tx.gas,
      gasPrice: GAS_PRICE,
      skipBalance,
    });
  }

  /** What a transaction boundary clears: warm addresses, original storage values, transient storage. */
  private async settle(): Promise<void> {
    await this.evm.journal.cleanup();
    this.state.originalStorageCache.clear();
    this.evm.transientStorage.clear();
  }
}

function internalHash(tx: TxInput, blockNumber: number, timestamp: number): Hex {
  return keccak256(
    concatHex([
      pad(numberToHex(blockNumber), { size: 32 }),
      pad(numberToHex(timestamp), { size: 32 }),
      tx.from,
      tx.to ?? "0x",
      tx.data,
    ]),
  );
}
