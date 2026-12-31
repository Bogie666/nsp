//! COYN Arena — non-custodial SOL escrow for the Flip and Mine games.
//!
//! Trust boundary (explicit):
//! - Flip market start/end prices are posted by the configured authority/keeper.
//!   The program enforces pool accounting, escrow, payouts, and fee limits.
//! - Mine outcomes are committed on-chain before the round opens and revealed after
//!   it closes. Anyone may reveal; the commitment fixes the outcome.
//! - All player funds sit in a program-controlled vault PDA. Fees are tracked
//!   separately and can only be withdrawn by the configured treasury via the authority.

use solana_program::{
    account_info::{next_account_info, AccountInfo},
    clock::Clock,
    entrypoint,
    entrypoint::ProgramResult,
    hash,
    msg,
    program::{invoke, invoke_signed},
    program_error::ProgramError,
    pubkey::Pubkey,
    rent::Rent,
    system_instruction,
    sysvar::Sysvar,
};

solana_program::declare_id!("DziKG37cpjyyGgjf51qcSnPaFvbAXCc6YCfEZXGt1b9K");

entrypoint!(process_instruction);

pub const CONFIG_SEED: &[u8] = b"config";
pub const VAULT_SEED: &[u8] = b"vault";
pub const FLIP_SEED: &[u8] = b"flip";
pub const FLIP_BET_SEED: &[u8] = b"fbet";
pub const MINE_SEED: &[u8] = b"mine";
pub const MINE_BET_SEED: &[u8] = b"mbet";

pub const CONFIG_LEN: usize = 76;
pub const FLIP_LEN: usize = 72;
pub const FLIP_BET_LEN: usize = 11;
pub const MINE_LEN: usize = 284;
pub const MINE_BET_LEN: usize = 16;
pub const BLOCKS: usize = 25;

const ERR_BAD_TAG: u32 = 1;
const ERR_BAD_ACCOUNT: u32 = 2;
const ERR_BAD_AUTHORITY: u32 = 3;
const ERR_PAUSED: u32 = 4;
const ERR_BAD_STATE: u32 = 5;
const ERR_TIMING: u32 = 6;
const ERR_BAD_INPUT: u32 = 7;
const ERR_ALREADY_CLAIMED: u32 = 8;
const ERR_COMMIT: u32 = 9;
const ERR_FEES: u32 = 10;

fn err(code: u32) -> ProgramError {
    ProgramError::Custom(code)
}

fn rd_u16(d: &[u8], o: usize) -> u16 {
    u16::from_le_bytes([d[o], d[o + 1]])
}
fn rd_u32(d: &[u8], o: usize) -> u32 {
    u32::from_le_bytes([d[o], d[o + 1], d[o + 2], d[o + 3]])
}
fn rd_u64(d: &[u8], o: usize) -> u64 {
    u64::from_le_bytes(d[o..o + 8].try_into().unwrap())
}
fn rd_i64(d: &[u8], o: usize) -> i64 {
    i64::from_le_bytes(d[o..o + 8].try_into().unwrap())
}
fn wr_u16(d: &mut [u8], o: usize, v: u16) {
    d[o..o + 2].copy_from_slice(&v.to_le_bytes());
}
fn wr_u32(d: &mut [u8], o: usize, v: u32) {
    d[o..o + 4].copy_from_slice(&v.to_le_bytes());
}
fn wr_u64(d: &mut [u8], o: usize, v: u64) {
    d[o..o + 8].copy_from_slice(&v.to_le_bytes());
}
fn wr_i64(d: &mut [u8], o: usize, v: i64) {
    d[o..o + 8].copy_from_slice(&v.to_le_bytes());
}

fn config_key(program_id: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[CONFIG_SEED], program_id).0
}
fn vault_key(program_id: &Pubkey) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[VAULT_SEED], program_id)
}
fn flip_key(program_id: &Pubkey, market_id: u16, round_id: u64) -> (Pubkey, u8) {
    Pubkey::find_program_address(
        &[FLIP_SEED, &market_id.to_le_bytes(), &round_id.to_le_bytes()],
        program_id,
    )
}
fn flip_bet_key(
    program_id: &Pubkey,
    round: &Pubkey,
    player: &Pubkey,
    side: u8,
) -> (Pubkey, u8) {
    Pubkey::find_program_address(
        &[FLIP_BET_SEED, round.as_ref(), player.as_ref(), &[side]],
        program_id,
    )
}
fn mine_key(program_id: &Pubkey, round_id: u64) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[MINE_SEED, &round_id.to_le_bytes()], program_id)
}
fn mine_bet_key(program_id: &Pubkey, round: &Pubkey, player: &Pubkey) -> (Pubkey, u8) {
    Pubkey::find_program_address(
        &[MINE_BET_SEED, round.as_ref(), player.as_ref()],
        program_id,
    )
}

fn create_pda<'a>(
    payer: &AccountInfo<'a>,
    target: &AccountInfo<'a>,
    system_program: &AccountInfo<'a>,
    program_id: &Pubkey,
    seeds: &[&[u8]],
    size: usize,
) -> ProgramResult {
    let rent = Rent::get()?.minimum_balance(size);
    let ix = system_instruction::create_account(
        payer.key,
        target.key,
        rent,
        size as u64,
        program_id,
    );
    let signer_seeds: &[&[&[u8]]] = &[seeds];
    invoke_signed(&ix, &[payer.clone(), target.clone(), system_program.clone()], signer_seeds)
}

fn transfer_from_vault<'a>(
    vault: &AccountInfo<'a>,
    recipient: &AccountInfo<'a>,
    system_program: &AccountInfo<'a>,
    program_id: &Pubkey,
    amount: u64,
) -> ProgramResult {
    if amount == 0 {
        return Ok(());
    }
    let (vk, vb) = vault_key(program_id);
    if vault.key != &vk {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let ix = system_instruction::transfer(vault.key, recipient.key, amount);
    invoke_signed(
        &ix,
        &[vault.clone(), recipient.clone(), system_program.clone()],
        &[&[VAULT_SEED, &[vb]]],
    )
}

fn load_config<'a>(
    program_id: &Pubkey,
    config: &AccountInfo<'a>,
) -> Result<AccountInfo<'a>, ProgramError> {
    if config.key != &config_key(program_id)
        || config.owner != program_id
        || config.data_len() < CONFIG_LEN
    {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    Ok(config.clone())
}

fn authority_of(config: &AccountInfo) -> Pubkey {
    Pubkey::new_from_array(config.data.borrow()[0..32].try_into().unwrap())
}
fn treasury_of(config: &AccountInfo) -> Pubkey {
    Pubkey::new_from_array(config.data.borrow()[32..64].try_into().unwrap())
}
fn fee_bps_of(config: &AccountInfo) -> u16 {
    rd_u16(&config.data.borrow(), 64)
}
fn paused_of(config: &AccountInfo) -> bool {
    config.data.borrow()[66] != 0
}
fn fees_of(config: &AccountInfo) -> u64 {
    rd_u64(&config.data.borrow(), 67)
}
fn add_fees(config: &AccountInfo, amount: u64) -> ProgramResult {
    let mut d = config.data.borrow_mut();
    let cur = rd_u64(&d, 67);
    let next = cur.checked_add(amount).ok_or(err(ERR_FEES))?;
    wr_u64(&mut d, 67, next);
    Ok(())
}
fn sub_fees(config: &AccountInfo, amount: u64) -> ProgramResult {
    let mut d = config.data.borrow_mut();
    let cur = rd_u64(&d, 67);
    if amount > cur {
        return Err(err(ERR_FEES));
    }
    wr_u64(&mut d, 67, cur - amount);
    Ok(())
}

fn popcount25(mask: u32) -> usize {
    (mask & 0x01ff_ffff).count_ones() as usize
}

fn check_round_authority<'a>(
    program_id: &Pubkey,
    authority: &AccountInfo<'a>,
    config: &AccountInfo<'a>,
) -> ProgramResult {
    if !authority.is_signer || authority.key != &authority_of(config) {
        return Err(err(ERR_BAD_AUTHORITY));
    }
    if paused_of(config) {
        return Err(err(ERR_PAUSED));
    }
    if config.key != &config_key(program_id) || config.owner != program_id {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    Ok(())
}

pub fn process_instruction(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    input: &[u8],
) -> ProgramResult {
    let tag = *input.first().ok_or(err(ERR_BAD_TAG))?;
    match tag {
        0 => init_config(program_id, accounts, input),
        1 => set_paused(program_id, accounts, input),
        2 => open_flip(program_id, accounts, input),
        3 => place_flip(program_id, accounts, input),
        4 => settle_flip(program_id, accounts, input),
        5 => claim_flip(program_id, accounts, input),
        6 => cancel_flip(program_id, accounts, input),
        7 => open_mine(program_id, accounts, input),
        8 => place_mine(program_id, accounts, input),
        9 => reveal_mine(program_id, accounts, input),
        10 => claim_mine(program_id, accounts, input),
        11 => cancel_mine(program_id, accounts, input),
        12 => withdraw_fees(program_id, accounts, input),
        _ => Err(err(ERR_BAD_TAG)),
    }
}

/// 0: [authority signer, config writable, system_program]
fn init_config(program_id: &Pubkey, accounts: &[AccountInfo], input: &[u8]) -> ProgramResult {
    if input.len() != 35 {
        return Err(err(ERR_BAD_INPUT));
    }
    let it = &mut accounts.iter();
    let authority = next_account_info(it)?;
    let config = next_account_info(it)?;
    let system_program = next_account_info(it)?;
    if !authority.is_signer {
        return Err(err(ERR_BAD_AUTHORITY));
    }
    if config.key != &config_key(program_id) {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let treasury = Pubkey::new_from_array(input[1..33].try_into().unwrap());
    let fee_bps = rd_u16(input, 33);
    if fee_bps > 1000 {
        return Err(err(ERR_BAD_INPUT));
    }
    let (_, bump) = Pubkey::find_program_address(&[CONFIG_SEED], program_id);
    create_pda(
        authority,
        config,
        system_program,
        program_id,
        &[CONFIG_SEED, &[bump]],
        CONFIG_LEN,
    )?;
    let mut d = config.data.borrow_mut();
    d[0..32].copy_from_slice(authority.key.as_ref());
    d[32..64].copy_from_slice(treasury.as_ref());
    wr_u16(&mut d, 64, fee_bps);
    d[66] = 0;
    wr_u64(&mut d, 67, 0);
    d[75] = bump;
    Ok(())
}

/// 1: [authority signer, config writable]
fn set_paused(program_id: &Pubkey, accounts: &[AccountInfo], input: &[u8]) -> ProgramResult {
    if input.len() != 2 {
        return Err(err(ERR_BAD_INPUT));
    }
    let it = &mut accounts.iter();
    let authority = next_account_info(it)?;
    let config = load_config(program_id, next_account_info(it)?)?;
    if !authority.is_signer || authority.key != &authority_of(&config) {
        return Err(err(ERR_BAD_AUTHORITY));
    }
    config.data.borrow_mut()[66] = if input[1] == 0 { 0 } else { 1 };
    Ok(())
}

/// 2: [authority signer writable, config read, round writable, system_program]
/// data: tag(1) market_id(2) round_id(8) start_ts(8) end_ts(8) start_price(8)
fn open_flip(program_id: &Pubkey, accounts: &[AccountInfo], input: &[u8]) -> ProgramResult {
    if input.len() != 35 {
        return Err(err(ERR_BAD_INPUT));
    }
    let it = &mut accounts.iter();
    let authority = next_account_info(it)?;
    let config = load_config(program_id, next_account_info(it)?)?;
    let round = next_account_info(it)?;
    let system_program = next_account_info(it)?;
    check_round_authority(program_id, authority, &config)?;
    let market_id = rd_u16(input, 1);
    let round_id = rd_u64(input, 3);
    let start_ts = rd_i64(input, 11);
    let end_ts = rd_i64(input, 19);
    let start_price = rd_u64(input, 27);
    if end_ts <= start_ts || start_price == 0 {
        return Err(err(ERR_BAD_INPUT));
    }
    let (rk, rb) = flip_key(program_id, market_id, round_id);
    if round.key != &rk {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    create_pda(
        authority,
        round,
        system_program,
        program_id,
        &[FLIP_SEED, &market_id.to_le_bytes(), &round_id.to_le_bytes(), &[rb]],
        FLIP_LEN,
    )?;
    let mut d = round.data.borrow_mut();
    wr_u16(&mut d, 0, market_id);
    d[2] = 0;
    d[3] = 0;
    d[4] = rb;
    wr_u64(&mut d, 8, round_id);
    wr_i64(&mut d, 16, start_ts);
    wr_i64(&mut d, 24, end_ts);
    wr_u64(&mut d, 32, start_price);
    wr_u64(&mut d, 40, 0);
    wr_u64(&mut d, 48, 0);
    wr_u64(&mut d, 56, 0);
    wr_u64(&mut d, 64, 0);
    Ok(())
}

/// 3: [player signer writable, config read, round writable, bet writable, vault writable, system_program]
/// data: tag(1) market_id(2) round_id(8) side(1) amount(8)
fn place_flip(program_id: &Pubkey, accounts: &[AccountInfo], input: &[u8]) -> ProgramResult {
    if input.len() != 20 {
        return Err(err(ERR_BAD_INPUT));
    }
    let it = &mut accounts.iter();
    let player = next_account_info(it)?;
    let config = load_config(program_id, next_account_info(it)?)?;
    let round = next_account_info(it)?;
    let bet = next_account_info(it)?;
    let vault = next_account_info(it)?;
    let system_program = next_account_info(it)?;
    if !player.is_signer || paused_of(&config) {
        return Err(err(ERR_BAD_AUTHORITY));
    }
    let (vk, _) = vault_key(program_id);
    if vault.key != &vk || round.owner != program_id || round.data_len() < FLIP_LEN {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let market_id = rd_u16(input, 1);
    let round_id = rd_u64(input, 3);
    let side = input[11];
    let amount = rd_u64(input, 12);
    if side > 1 || amount == 0 {
        return Err(err(ERR_BAD_INPUT));
    }
    let (rk, _) = flip_key(program_id, market_id, round_id);
    if round.key != &rk {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let now = Clock::get()?.unix_timestamp;
    let (end_ts, state) = {
        let d = round.data.borrow();
        (rd_i64(&d, 24), d[2])
    };
    if state != 0 || now >= end_ts {
        return Err(err(ERR_BAD_STATE));
    }
    let (bk, bb) = flip_bet_key(program_id, round.key, player.key, side);
    if bet.key != &bk {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let existing = if bet.data_is_empty() {
        0
    } else {
        if bet.owner != program_id || bet.data_len() < FLIP_BET_LEN {
            return Err(err(ERR_BAD_ACCOUNT));
        }
        let d = bet.data.borrow();
        if d[1] != 0 {
            return Err(err(ERR_ALREADY_CLAIMED));
        }
        rd_u64(&d, 3)
    };
    let new_amount = existing.checked_add(amount).ok_or(err(ERR_BAD_INPUT))?;
    if bet.data_is_empty() {
        create_pda(
            player,
            bet,
            system_program,
            program_id,
            &[FLIP_BET_SEED, round.key.as_ref(), player.key.as_ref(), &[side], &[bb]],
            FLIP_BET_LEN,
        )?;
    }
    {
        let mut bd = bet.data.borrow_mut();
        bd[0] = side;
        bd[1] = 0;
        bd[2] = bb;
        wr_u64(&mut bd, 3, new_amount);
    }
    {
        let mut rd = round.data.borrow_mut();
        let pool_off = if side == 0 { 48 } else { 56 };
        let pool = rd_u64(&rd, pool_off)
            .checked_add(amount)
            .ok_or(err(ERR_BAD_INPUT))?;
        wr_u64(&mut rd, pool_off, pool);
    }
    invoke(
        &system_instruction::transfer(player.key, vault.key, amount),
        &[player.clone(), vault.clone(), system_program.clone()],
    )
}

/// 4: [authority signer, config writable, round writable]
/// data: tag(1) market_id(2) round_id(8) end_price(8)
fn settle_flip(program_id: &Pubkey, accounts: &[AccountInfo], input: &[u8]) -> ProgramResult {
    if input.len() != 19 {
        return Err(err(ERR_BAD_INPUT));
    }
    let it = &mut accounts.iter();
    let authority = next_account_info(it)?;
    let config = load_config(program_id, next_account_info(it)?)?;
    let round = next_account_info(it)?;
    check_round_authority(program_id, authority, &config)?;
    let market_id = rd_u16(input, 1);
    let round_id = rd_u64(input, 3);
    let end_price = rd_u64(input, 11);
    let (rk, _) = flip_key(program_id, market_id, round_id);
    if round.key != &rk || round.owner != program_id || round.data_len() < FLIP_LEN {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let now = Clock::get()?.unix_timestamp;
    let (state, end_ts, start_price, long_pool, short_pool) = {
        let d = round.data.borrow();
        (
            d[2],
            rd_i64(&d, 24),
            rd_u64(&d, 32),
            rd_u64(&d, 48),
            rd_u64(&d, 56),
        )
    };
    if state != 0 {
        return Err(err(ERR_BAD_STATE));
    }
    if now < end_ts {
        return Err(err(ERR_TIMING));
    }
    if end_price == 0 {
        return Err(err(ERR_BAD_INPUT));
    }
    let total = long_pool
        .checked_add(short_pool)
        .ok_or(err(ERR_BAD_INPUT))?;
    let winner_side: u8 = if end_price == start_price {
        2
    } else if end_price > start_price {
        0
    } else {
        1
    };
    let fee = if winner_side == 2 {
        0
    } else {
        ((total as u128) * (fee_bps_of(&config) as u128) / 10_000u128) as u64
    };
    let distributable = total - fee;
    if fee > 0 {
        add_fees(&config, fee)?;
    }
    let mut d = round.data.borrow_mut();
    d[2] = 1; // settled
    d[3] = winner_side;
    wr_u64(&mut d, 40, end_price);
    wr_u64(&mut d, 64, distributable);
    Ok(())
}

/// 5: [player signer writable, config read, round read, bet writable, vault writable, system_program]
/// data: tag(1) market_id(2) round_id(8) side(1)
fn claim_flip(program_id: &Pubkey, accounts: &[AccountInfo], input: &[u8]) -> ProgramResult {
    if input.len() != 12 {
        return Err(err(ERR_BAD_INPUT));
    }
    let it = &mut accounts.iter();
    let player = next_account_info(it)?;
    let config = load_config(program_id, next_account_info(it)?)?;
    let round = next_account_info(it)?;
    let bet = next_account_info(it)?;
    let vault = next_account_info(it)?;
    let system_program = next_account_info(it)?;
    if !player.is_signer {
        return Err(err(ERR_BAD_AUTHORITY));
    }
    let _ = &config;
    let market_id = rd_u16(input, 1);
    let round_id = rd_u64(input, 3);
    let side = input[11];
    if side > 1 {
        return Err(err(ERR_BAD_INPUT));
    }
    let (rk, _) = flip_key(program_id, market_id, round_id);
    if round.key != &rk || round.owner != program_id || round.data_len() < FLIP_LEN {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let (bk, _) = flip_bet_key(program_id, round.key, player.key, side);
    if bet.key != &bk || bet.owner != program_id || bet.data_len() < FLIP_BET_LEN {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let (state, winner_side, long_pool, short_pool, distributable) = {
        let d = round.data.borrow();
        (
            d[2],
            d[3],
            rd_u64(&d, 48),
            rd_u64(&d, 56),
            rd_u64(&d, 64),
        )
    };
    if state != 1 && state != 2 {
        return Err(err(ERR_BAD_STATE));
    }
    let payout = {
        let mut bd = bet.data.borrow_mut();
        if bd[1] != 0 {
            return Err(err(ERR_ALREADY_CLAIMED));
        }
        let amount = rd_u64(&bd, 3);
        bd[1] = 1;
        if state == 2 || winner_side == 2 {
            amount
        } else if side == winner_side {
            let win_pool = if side == 0 { long_pool } else { short_pool };
            if win_pool == 0 {
                0
            } else {
                ((amount as u128) * (distributable as u128) / (win_pool as u128)) as u64
            }
        } else {
            0
        }
    };
    transfer_from_vault(vault, player, system_program, program_id, payout)?;
    msg!("flip claim payout={}", payout);
    Ok(())
}

/// 6: [authority signer, config read, round writable]
/// data: tag(1) market_id(2) round_id(8)
fn cancel_flip(program_id: &Pubkey, accounts: &[AccountInfo], input: &[u8]) -> ProgramResult {
    if input.len() != 11 {
        return Err(err(ERR_BAD_INPUT));
    }
    let it = &mut accounts.iter();
    let authority = next_account_info(it)?;
    let config = load_config(program_id, next_account_info(it)?)?;
    let round = next_account_info(it)?;
    check_round_authority(program_id, authority, &config)?;
    let market_id = rd_u16(input, 1);
    let round_id = rd_u64(input, 3);
    let (rk, _) = flip_key(program_id, market_id, round_id);
    if round.key != &rk || round.owner != program_id || round.data_len() < FLIP_LEN {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let mut d = round.data.borrow_mut();
    if d[2] != 0 {
        return Err(err(ERR_BAD_STATE));
    }
    d[2] = 2;
    Ok(())
}

/// 7: [authority signer writable, config read, round writable, system_program]
/// data: tag(1) round_id(8) start_ts(8) end_ts(8) commit(32)
fn open_mine(program_id: &Pubkey, accounts: &[AccountInfo], input: &[u8]) -> ProgramResult {
    if input.len() != 57 {
        return Err(err(ERR_BAD_INPUT));
    }
    let it = &mut accounts.iter();
    let authority = next_account_info(it)?;
    let config = load_config(program_id, next_account_info(it)?)?;
    let round = next_account_info(it)?;
    let system_program = next_account_info(it)?;
    check_round_authority(program_id, authority, &config)?;
    let round_id = rd_u64(input, 1);
    let start_ts = rd_i64(input, 9);
    let end_ts = rd_i64(input, 17);
    let commit = &input[25..57];
    if end_ts <= start_ts || commit.iter().all(|b| *b == 0) {
        return Err(err(ERR_BAD_INPUT));
    }
    let (rk, rb) = mine_key(program_id, round_id);
    if round.key != &rk {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    create_pda(
        authority,
        round,
        system_program,
        program_id,
        &[MINE_SEED, &round_id.to_le_bytes(), &[rb]],
        MINE_LEN,
    )?;
    let mut d = round.data.borrow_mut();
    d[0] = 0;
    d[1] = rb;
    d[2] = 255;
    wr_u64(&mut d, 4, round_id);
    wr_i64(&mut d, 12, start_ts);
    wr_i64(&mut d, 20, end_ts);
    d[28..60].copy_from_slice(commit);
    wr_u64(&mut d, 60, 0);
    for i in 0..BLOCKS {
        wr_u64(&mut d, 68 + i * 8, 0);
    }
    wr_u64(&mut d, 268, 0);
    wr_u64(&mut d, 276, 0);
    Ok(())
}

/// 8: [player signer writable, config read, round writable, bet writable, vault writable, system_program]
/// data: tag(1) round_id(8) mask(4) per_block(8)
fn place_mine(program_id: &Pubkey, accounts: &[AccountInfo], input: &[u8]) -> ProgramResult {
    if input.len() != 21 {
        return Err(err(ERR_BAD_INPUT));
    }
    let it = &mut accounts.iter();
    let player = next_account_info(it)?;
    let config = load_config(program_id, next_account_info(it)?)?;
    let round = next_account_info(it)?;
    let bet = next_account_info(it)?;
    let vault = next_account_info(it)?;
    let system_program = next_account_info(it)?;
    if !player.is_signer || paused_of(&config) {
        return Err(err(ERR_BAD_AUTHORITY));
    }
    let (vk, _) = vault_key(program_id);
    if vault.key != &vk || round.owner != program_id || round.data_len() < MINE_LEN {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let round_id = rd_u64(input, 1);
    let mask = rd_u32(input, 9);
    let per_block = rd_u64(input, 13);
    if mask == 0 || (mask & !0x01ff_ffff) != 0 || per_block == 0 {
        return Err(err(ERR_BAD_INPUT));
    }
    let (rk, _) = mine_key(program_id, round_id);
    if round.key != &rk {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let now = Clock::get()?.unix_timestamp;
    let (state, end_ts) = {
        let d = round.data.borrow();
        (d[0], rd_i64(&d, 20))
    };
    if state != 0 || now >= end_ts {
        return Err(err(ERR_BAD_STATE));
    }
    let (bk, bb) = mine_bet_key(program_id, round.key, player.key);
    if bet.key != &bk || !bet.data_is_empty() {
        return Err(err(ERR_ALREADY_CLAIMED));
    }
    let count = popcount25(mask);
    let total = (per_block as u128)
        .checked_mul(count as u128)
        .and_then(|v| u64::try_from(v).ok())
        .ok_or(err(ERR_BAD_INPUT))?;
    create_pda(
        player,
        bet,
        system_program,
        program_id,
        &[MINE_BET_SEED, round.key.as_ref(), player.key.as_ref(), &[bb]],
        MINE_BET_LEN,
    )?;
    {
        let mut bd = bet.data.borrow_mut();
        bd[0] = 0;
        bd[1] = bb;
        wr_u32(&mut bd, 4, mask);
        wr_u64(&mut bd, 8, per_block);
    }
    {
        let mut rd = round.data.borrow_mut();
        let tp = rd_u64(&rd, 60).checked_add(total).ok_or(err(ERR_BAD_INPUT))?;
        wr_u64(&mut rd, 60, tp);
        for i in 0..BLOCKS {
            if mask & (1u32 << i) != 0 {
                let off = 68 + i * 8;
                let p = rd_u64(&rd, off).checked_add(per_block).ok_or(err(ERR_BAD_INPUT))?;
                wr_u64(&mut rd, off, p);
            }
        }
    }
    invoke(
        &system_instruction::transfer(player.key, vault.key, total),
        &[player.clone(), vault.clone(), system_program.clone()],
    )
}

/// 9: [config writable, round writable] (permissionless)
/// data: tag(1) round_id(8) salt(32)
fn reveal_mine(program_id: &Pubkey, accounts: &[AccountInfo], input: &[u8]) -> ProgramResult {
    if input.len() != 41 {
        return Err(err(ERR_BAD_INPUT));
    }
    let it = &mut accounts.iter();
    let config = load_config(program_id, next_account_info(it)?)?;
    let round = next_account_info(it)?;
    let round_id = rd_u64(input, 1);
    let salt = &input[9..41];
    let (rk, _) = mine_key(program_id, round_id);
    if round.key != &rk || round.owner != program_id || round.data_len() < MINE_LEN {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let now = Clock::get()?.unix_timestamp;
    let (state, end_ts, commit, total) = {
        let d = round.data.borrow();
        (
            d[0],
            rd_i64(&d, 20),
            d[28..60].to_vec(),
            rd_u64(&d, 60),
        )
    };
    if state != 0 {
        return Err(err(ERR_BAD_STATE));
    }
    if now < end_ts {
        return Err(err(ERR_TIMING));
    }
    let h = hash::hash(salt);
    if h.as_ref() != commit.as_slice() {
        return Err(err(ERR_COMMIT));
    }
    let raw = u64::from_le_bytes(h.as_ref()[0..8].try_into().unwrap());
    let mut occupied = 0u64;
    {
        let d = round.data.borrow();
        for i in 0..BLOCKS {
            if rd_u64(&d, 68 + i * 8) > 0 {
                occupied += 1;
            }
        }
    }
    let mut winner: u8 = 255;
    let mut winning_pot = 0u64;
    if occupied > 0 {
        let mut pick = raw % occupied;
        let d = round.data.borrow();
        for i in 0..BLOCKS {
            let p = rd_u64(&d, 68 + i * 8);
            if p == 0 {
                continue;
            }
            if pick == 0 {
                winner = i as u8;
                winning_pot = p;
                break;
            }
            pick -= 1;
        }
    }
    let fee = if occupied == 0 {
        0
    } else {
        ((total as u128) * (fee_bps_of(&config) as u128) / 10_000u128) as u64
    };
    let distributable = total - fee;
    if fee > 0 {
        add_fees(&config, fee)?;
    }
    let mut d = round.data.borrow_mut();
    d[0] = 1;
    d[2] = winner;
    wr_u64(&mut d, 268, distributable);
    wr_u64(&mut d, 276, winning_pot);
    msg!(
        "mine reveal round={} winner={} pot={} distributable={}",
        round_id,
        winner,
        total,
        distributable
    );
    Ok(())
}

/// 10: [player signer writable, config read, round read, bet writable, vault writable, system_program]
/// data: tag(1) round_id(8)
fn claim_mine(program_id: &Pubkey, accounts: &[AccountInfo], input: &[u8]) -> ProgramResult {
    if input.len() != 9 {
        return Err(err(ERR_BAD_INPUT));
    }
    let it = &mut accounts.iter();
    let player = next_account_info(it)?;
    let _config = load_config(program_id, next_account_info(it)?)?;
    let round = next_account_info(it)?;
    let bet = next_account_info(it)?;
    let vault = next_account_info(it)?;
    let system_program = next_account_info(it)?;
    if !player.is_signer {
        return Err(err(ERR_BAD_AUTHORITY));
    }
    let round_id = rd_u64(input, 1);
    let (rk, _) = mine_key(program_id, round_id);
    if round.key != &rk || round.owner != program_id || round.data_len() < MINE_LEN {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let (bk, _) = mine_bet_key(program_id, round.key, player.key);
    if bet.key != &bk || bet.owner != program_id || bet.data_len() < MINE_BET_LEN {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let (state, winner, distributable, winning_pot) = {
        let d = round.data.borrow();
        (d[0], d[2], rd_u64(&d, 268), rd_u64(&d, 276))
    };
    if state != 1 && state != 2 {
        return Err(err(ERR_BAD_STATE));
    }
    let payout = {
        let mut bd = bet.data.borrow_mut();
        if bd[0] != 0 {
            return Err(err(ERR_ALREADY_CLAIMED));
        }
        let mask = rd_u32(&bd, 4);
        let per_block = rd_u64(&bd, 8);
        bd[0] = 1;
        if state == 2 {
            per_block * (popcount25(mask) as u64)
        } else if winner < 25 && (mask & (1u32 << winner)) != 0 && winning_pot > 0 {
            ((per_block as u128) * (distributable as u128) / (winning_pot as u128)) as u64
        } else {
            0
        }
    };
    transfer_from_vault(vault, player, system_program, program_id, payout)?;
    msg!("mine claim payout={}", payout);
    Ok(())
}

/// 11: [authority signer, config read, round writable]
/// data: tag(1) round_id(8)
fn cancel_mine(program_id: &Pubkey, accounts: &[AccountInfo], input: &[u8]) -> ProgramResult {
    if input.len() != 9 {
        return Err(err(ERR_BAD_INPUT));
    }
    let it = &mut accounts.iter();
    let authority = next_account_info(it)?;
    let config = load_config(program_id, next_account_info(it)?)?;
    let round = next_account_info(it)?;
    check_round_authority(program_id, authority, &config)?;
    let round_id = rd_u64(input, 1);
    let (rk, _) = mine_key(program_id, round_id);
    if round.key != &rk || round.owner != program_id || round.data_len() < MINE_LEN {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let mut d = round.data.borrow_mut();
    if d[0] != 0 {
        return Err(err(ERR_BAD_STATE));
    }
    d[0] = 2;
    Ok(())
}

/// 12: [authority signer, config writable, vault writable, treasury writable, system_program]
/// data: tag(1) amount(8)
fn withdraw_fees(program_id: &Pubkey, accounts: &[AccountInfo], input: &[u8]) -> ProgramResult {
    if input.len() != 9 {
        return Err(err(ERR_BAD_INPUT));
    }
    let it = &mut accounts.iter();
    let authority = next_account_info(it)?;
    let config = load_config(program_id, next_account_info(it)?)?;
    let vault = next_account_info(it)?;
    let treasury = next_account_info(it)?;
    let system_program = next_account_info(it)?;
    if !authority.is_signer || authority.key != &authority_of(&config) {
        return Err(err(ERR_BAD_AUTHORITY));
    }
    if treasury.key != &treasury_of(&config) {
        return Err(err(ERR_BAD_ACCOUNT));
    }
    let amount = rd_u64(input, 1);
    if amount == 0 {
        return Err(err(ERR_BAD_INPUT));
    }
    sub_fees(&config, amount)?;
    transfer_from_vault(vault, treasury, system_program, program_id, amount)?;
    Ok(())
}
