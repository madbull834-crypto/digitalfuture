-- PostgreSQL projection schema for a future persistent indexer.
-- The current history API reads logs from RPC directly.
CREATE TABLE membership_events (
    chain_id numeric(78, 0) NOT NULL,
    contract_address varchar(42) NOT NULL,
    block_number bigint NOT NULL,
    block_hash varchar(66) NOT NULL,
    transaction_hash varchar(66) NOT NULL,
    log_index integer NOT NULL,
    event_name text NOT NULL,
    event_args jsonb NOT NULL,
    PRIMARY KEY (chain_id, contract_address, transaction_hash, log_index)
);

CREATE INDEX membership_events_block_idx
    ON membership_events (chain_id, contract_address, block_number, log_index);
