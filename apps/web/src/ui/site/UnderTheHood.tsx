import type { ReactNode } from "react";
import { Link } from "react-router";
import { type AppConfig, monadAddress } from "../../chain/config";
import { shortAddress } from "../../lib/format";
import { CONTRACTS_URL, IDENTITY_SPEC_URL, REPO_URL } from "./copy";

/** The credits: what runs in this showcase and what ran on Monad testnet during the hackathon. */
export function UnderTheHood({ config }: { config: AppConfig | undefined }) {
  return (
    <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3" data-testid="under-the-hood">
      <Credit
        term="Contracts in your browser"
        detail={
          <Link to="/pulse" className="link">
            pulse →
          </Link>
        }
      >
        Deployed bytecode runs on an in-browser EVM at the same addresses. Every seat, door key and check-in
        is a real contract call. No server, no database.
      </Credit>
      <Credit
        term="One passkey, many keys"
        detail={
          <a href={IDENTITY_SPEC_URL} className="link" target="_blank" rel="noreferrer">
            identity spec →
          </a>
        }
      >
        Mera derives separate account, door and vault keys from one passkey using distinct salts.
      </Credit>
      <Credit
        term="Sponsored transactions"
        detail={config ? <Addr address={config.forwarder} label="forwarder" /> : null}
      >
        ERC-2771 forwarder sponsors free seats, door keys, resale actions and check-ins. Paid seats use your
        account.
      </Credit>
      <Credit
        term="Contracts & source"
        detail={
          <span className="flex flex-wrap gap-x-3">
            {config ? <Addr address={config.factory} label="factory" /> : null}
            <a href={CONTRACTS_URL} className="link" target="_blank" rel="noreferrer">
              Solidity →
            </a>
            <a href={REPO_URL} className="link" target="_blank" rel="noreferrer">
              GitHub →
            </a>
          </span>
        }
      >
        The factory deploys an ERC-721 event contract. Identity-bound seats move only through capped resale.
      </Credit>
      <Credit term="Monad Metropolis" detail="Monad testnet · 10143">
        Built solo for the 2026 hackathon, track Social, Attention &amp; Culture. That version ran on Monad
        testnet with a Node relayer, Envio HyperIndex and Alchemy RPC. All of it is in the repo.
      </Credit>
    </dl>
  );
}

function Credit({ term, detail, children }: { term: string; detail: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-4">
      <dt className="display text-2xl">{term}</dt>
      <dd className="text-sm text-paper/75">{children}</dd>
      {detail ? <dd className="mono text-[11px] text-muted">{detail}</dd> : null}
    </div>
  );
}

function Addr({ address, label }: { address: string; label: string }) {
  return (
    <a href={monadAddress(address)} className="link" target="_blank" rel="noreferrer" title={address}>
      {label} {shortAddress(address)} on Monad →
    </a>
  );
}
