import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync as SqliteDatabaseSync } from 'node:sqlite';
import pg from 'pg';
import { backfillStampIssuanceLogs } from './stampLog.ts';

export interface DbExecutor {
  queryAll<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined>;
  execute(sql: string, params?: unknown[]): Promise<void>;
}

export interface DbClient extends DbExecutor {
  isPostgres: boolean;
  transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T>;
}

/**
 * Convert `?` placeholders (outside single-quoted SQL string literals) to PostgreSQL `$1, $2, ...`.
 */
function toPgParamsSql(sql: string): string {
  let out = '';
  let idx = 1;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "'";
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
    } else if (ch === '?' && !inSingleQuote) {
      out += `$${idx++}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function normalizePgConnectionString(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const sslmode = parsed.searchParams.get('sslmode');
    if (sslmode === 'require' && !parsed.searchParams.has('uselibpqcompat')) {
      parsed.searchParams.set('sslmode', 'verify-full');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

class PostgresClient implements DbClient {
  public readonly isPostgres = true;
  private pool: pg.Pool;

  constructor(databaseUrl: string) {
    this.pool = new pg.Pool({
      connectionString: normalizePgConnectionString(databaseUrl),
      max: 5,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 15_000,
    });
    this.pool.on('error', (err) => {
      console.error('PostgreSQL pool idle client error:', err.message);
    });
  }

  private wrapRunner(runner: pg.Pool | pg.PoolClient): DbExecutor {
    return {
      async queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
        const res = await runner.query(toPgParamsSql(sql), params);
        return res.rows as T[];
      },
      async queryOne<T = Record<string, unknown>>(
        sql: string,
        params: unknown[] = [],
      ): Promise<T | undefined> {
        const res = await runner.query(toPgParamsSql(sql), params);
        return res.rows[0] as T | undefined;
      },
      async execute(sql: string, params: unknown[] = []): Promise<void> {
        await runner.query(toPgParamsSql(sql), params);
      },
    };
  }

  async queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.wrapRunner(this.pool).queryAll<T>(sql, params);
  }

  async queryOne<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T | undefined> {
    return this.wrapRunner(this.pool).queryOne<T>(sql, params);
  }

  async execute(sql: string, params: unknown[] = []): Promise<void> {
    return this.wrapRunner(this.pool).execute(sql, params);
  }

  async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(this.wrapRunner(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback failure
      }
      throw err;
    } finally {
      client.release();
    }
  }
}

class SqliteClient implements DbClient {
  public readonly isPostgres = false;
  private db: SqliteDatabaseSync;
  private txQueue: Promise<unknown> = Promise.resolve();

  constructor(db: SqliteDatabaseSync) {
    this.db = db;
  }

  async queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    return stmt.all(...(params as never[])) as T[];
  }

  async queryOne<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T | undefined> {
    const stmt = this.db.prepare(sql);
    return stmt.get(...(params as never[])) as T | undefined;
  }

  async execute(sql: string, params: unknown[] = []): Promise<void> {
    if (params.length === 0) {
      this.db.exec(sql);
      return;
    }
    this.db.prepare(sql).run(...(params as never[]));
  }

  async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    // Serialize transactions on a single SQLite connection so BEGIN IMMEDIATE never overlaps across async awaits
    const run = this.txQueue.then(async () => {
      this.db.exec('BEGIN IMMEDIATE;');
      try {
        const result = await fn(this);
        this.db.exec('COMMIT;');
        return result;
      } catch (err) {
        try {
          this.db.exec('ROLLBACK;');
        } catch {
          // ignore
        }
        throw err;
      }
    });
    this.txQueue = run.catch(() => undefined);
    return run;
  }
}

async function initSchema(db: DbClient): Promise<void> {
  if (db.isPostgres) {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS vendors (
        uid TEXT PRIMARY KEY,
        cnic TEXT UNIQUE NOT NULL,
        cnic_display TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        email TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL,
        phone_norm TEXT NOT NULL DEFAULT '',
        vendor_code TEXT NOT NULL,
        city_code TEXT NOT NULL,
        office_location TEXT NOT NULL,
        photo_image TEXT NOT NULL DEFAULT '',
        cnic_front_image TEXT NOT NULL DEFAULT '',
        cnic_back_image TEXT NOT NULL DEFAULT '',
        stock_100 INTEGER NOT NULL DEFAULT 0,
        stock_200 INTEGER NOT NULL DEFAULT 0,
        stock_300 INTEGER NOT NULL DEFAULT 0,
        total_issued INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        admin_note TEXT NOT NULL DEFAULT '',
        warning_message TEXT NOT NULL DEFAULT '',
        warning_at TEXT NOT NULL DEFAULT '',
        high_value_enabled INTEGER NOT NULL DEFAULT 0,
        high_value_free_access INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS challans (
        id TEXT PRIMARY KEY,
        vendor_uid TEXT NOT NULL,
        vendor_name TEXT NOT NULL,
        vendor_code TEXT NOT NULL,
        vendor_phone TEXT NOT NULL,
        vendor_cnic TEXT NOT NULL,
        qty_100 INTEGER NOT NULL DEFAULT 0,
        qty_200 INTEGER NOT NULL DEFAULT 0,
        qty_300 INTEGER NOT NULL DEFAULT 0,
        rate_100 INTEGER NOT NULL DEFAULT 50,
        rate_200 INTEGER NOT NULL DEFAULT 100,
        rate_300 INTEGER NOT NULL DEFAULT 150,
        total_amount INTEGER NOT NULL,
        payment_method TEXT NOT NULL,
        transaction_id TEXT NOT NULL,
        sender_account TEXT NOT NULL,
        slip_image TEXT NOT NULL DEFAULT '',
        slip_meta_json TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        admin_note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS stamps (
        id TEXT PRIMARY KEY,
        vendor_uid TEXT NOT NULL,
        vendor_information TEXT NOT NULL,
        type TEXT NOT NULL,
        amount INTEGER NOT NULL,
        amount_in_words TEXT NOT NULL,
        description TEXT NOT NULL,
        applicant_name TEXT NOT NULL,
        applicant_cnic TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        relation_name TEXT NOT NULL,
        applicant_contact TEXT NOT NULL DEFAULT '',
        applicant_email TEXT NOT NULL DEFAULT '',
        agent TEXT NOT NULL,
        address TEXT NOT NULL,
        reason TEXT NOT NULL,
        issue_date_display TEXT NOT NULL,
        validity_date_display TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'valid',
        vendor_seq INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS email_senders (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL DEFAULT '',
        email TEXT UNIQUE NOT NULL,
        smtp_host TEXT NOT NULL DEFAULT 'smtp.gmail.com',
        smtp_port INTEGER NOT NULL DEFAULT 465,
        smtp_user TEXT NOT NULL,
        app_password_enc TEXT NOT NULL,
        daily_limit INTEGER NOT NULL DEFAULT 450,
        sent_today INTEGER NOT NULL DEFAULT 0,
        total_sent INTEGER NOT NULL DEFAULT 0,
        last_sent_date TEXT NOT NULL DEFAULT '',
        last_error TEXT NOT NULL DEFAULT '',
        last_used_at TEXT NOT NULL DEFAULT '',
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS email_logs (
        id TEXT PRIMARY KEY,
        template_type TEXT NOT NULL,
        to_email TEXT NOT NULL,
        from_email TEXT NOT NULL,
        subject TEXT NOT NULL,
        status TEXT NOT NULL,
        error_message TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS email_otps (
        id TEXT PRIMARY KEY,
        vendor_uid TEXT NOT NULL,
        purpose TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        expires_at BIGINT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        used INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS active_sessions (
        user_key TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL,
        last_seen BIGINT NOT NULL,
        expires_at BIGINT NOT NULL,
        tab_closing_at BIGINT NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS remember_tokens (
        token_hash TEXT PRIMARY KEY,
        user_key TEXT NOT NULL,
        role TEXT NOT NULL,
        cnic_display TEXT NOT NULL,
        display_name TEXT NOT NULL DEFAULT '',
        expires_at BIGINT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS vendor_notifications (
        id TEXT PRIMARY KEY,
        vendor_uid TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'rate_update',
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        meta_json TEXT NOT NULL DEFAULT '',
        dismissed INTEGER NOT NULL DEFAULT 0,
        dismissed_at TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS amount_qr_codes (
        amount INTEGER PRIMARY KEY,
        qr_image TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS high_value_challans (
        id TEXT PRIMARY KEY,
        psid TEXT NOT NULL,
        vendor_uid TEXT NOT NULL,
        vendor_name TEXT NOT NULL,
        vendor_code TEXT NOT NULL,
        vendor_phone TEXT NOT NULL,
        vendor_cnic TEXT NOT NULL,
        stamp_type TEXT NOT NULL,
        head_of_account TEXT NOT NULL,
        district TEXT NOT NULL,
        tehsil TEXT NOT NULL,
        denomination INTEGER NOT NULL,
        amount_in_words TEXT NOT NULL,
        purpose TEXT NOT NULL,
        party_mode TEXT NOT NULL DEFAULT 'two-party',
        reason TEXT NOT NULL DEFAULT '',
        contract_amount INTEGER NOT NULL DEFAULT 0,
        property_address TEXT NOT NULL DEFAULT '',
        tendered_by TEXT NOT NULL,
        duty_paid_by TEXT NOT NULL DEFAULT 'First Party',
        agent_json TEXT NOT NULL DEFAULT '',
        first_party_json TEXT NOT NULL,
        second_party_json TEXT NOT NULL,
        payment_method TEXT NOT NULL DEFAULT '',
        transaction_id TEXT NOT NULL DEFAULT '',
        sender_account TEXT NOT NULL DEFAULT '',
        slip_image TEXT NOT NULL DEFAULT '',
        slip_meta_json TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'unpaid',
        stamp_id TEXT NOT NULL DEFAULT '',
        issued_at TEXT NOT NULL DEFAULT '',
        admin_note TEXT NOT NULL DEFAULT '',
        printed_on_display TEXT NOT NULL,
        valid_till_display TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_push_subscriptions (
        endpoint TEXT PRIMARY KEY,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        user_agent TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS stamp_issuance_logs (
        id TEXT PRIMARY KEY,
        log_date TEXT NOT NULL,
        issued_time_display TEXT NOT NULL,
        issued_at_display TEXT NOT NULL,
        vendor_uid TEXT NOT NULL,
        vendor_name TEXT NOT NULL,
        vendor_code TEXT NOT NULL,
        category TEXT NOT NULL,
        access_mode TEXT NOT NULL,
        stamp_id TEXT UNIQUE NOT NULL,
        challan_id TEXT NOT NULL DEFAULT '',
        psid TEXT NOT NULL DEFAULT '',
        amount INTEGER NOT NULL,
        party_mode TEXT NOT NULL DEFAULT 'low',
        purpose TEXT NOT NULL DEFAULT '',
        reason TEXT NOT NULL DEFAULT '',
        applicant_name TEXT NOT NULL DEFAULT '',
        applicant_cnic TEXT NOT NULL DEFAULT '',
        second_party_name TEXT NOT NULL DEFAULT '',
        payment_settled INTEGER NOT NULL DEFAULT 0,
        payment_settled_at TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS vendor_ledger_payments (
        id TEXT PRIMARY KEY,
        vendor_uid TEXT NOT NULL,
        vendor_name TEXT NOT NULL,
        vendor_code TEXT NOT NULL,
        amount_paid INTEGER NOT NULL,
        stamps_covered INTEGER NOT NULL DEFAULT 0,
        payment_method TEXT NOT NULL DEFAULT 'Cash',
        note TEXT NOT NULL DEFAULT '',
        linked_stamp_id TEXT NOT NULL DEFAULT '',
        paid_date TEXT NOT NULL,
        paid_time_display TEXT NOT NULL,
        paid_at_display TEXT NOT NULL,
        due_before INTEGER NOT NULL DEFAULT 0,
        balance_after INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      ALTER TABLE stamp_issuance_logs ADD COLUMN IF NOT EXISTS payment_settled INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE stamp_issuance_logs ADD COLUMN IF NOT EXISTS payment_settled_at TEXT NOT NULL DEFAULT '';

      ALTER TABLE vendors ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '';
      ALTER TABLE vendors ADD COLUMN IF NOT EXISTS phone_norm TEXT NOT NULL DEFAULT '';
      ALTER TABLE vendors ADD COLUMN IF NOT EXISTS photo_image TEXT NOT NULL DEFAULT '';
      ALTER TABLE vendors ADD COLUMN IF NOT EXISTS cnic_front_image TEXT NOT NULL DEFAULT '';
      ALTER TABLE vendors ADD COLUMN IF NOT EXISTS cnic_back_image TEXT NOT NULL DEFAULT '';
      ALTER TABLE vendors ADD COLUMN IF NOT EXISTS admin_note TEXT NOT NULL DEFAULT '';
      ALTER TABLE vendors ADD COLUMN IF NOT EXISTS warning_message TEXT NOT NULL DEFAULT '';
      ALTER TABLE vendors ADD COLUMN IF NOT EXISTS warning_at TEXT NOT NULL DEFAULT '';
      ALTER TABLE vendors ADD COLUMN IF NOT EXISTS high_value_enabled INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE vendors ADD COLUMN IF NOT EXISTS high_value_free_access INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE stamps ADD COLUMN IF NOT EXISTS vendor_seq INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE challans ADD COLUMN IF NOT EXISTS rate_100 INTEGER NOT NULL DEFAULT 50;
      ALTER TABLE challans ADD COLUMN IF NOT EXISTS rate_200 INTEGER NOT NULL DEFAULT 100;
      ALTER TABLE challans ADD COLUMN IF NOT EXISTS rate_300 INTEGER NOT NULL DEFAULT 150;
      ALTER TABLE challans ADD COLUMN IF NOT EXISTS slip_meta_json TEXT NOT NULL DEFAULT '';
      ALTER TABLE high_value_challans ADD COLUMN IF NOT EXISTS duty_paid_by TEXT NOT NULL DEFAULT 'First Party';
      ALTER TABLE high_value_challans ADD COLUMN IF NOT EXISTS party_mode TEXT NOT NULL DEFAULT 'two-party';
      ALTER TABLE high_value_challans ADD COLUMN IF NOT EXISTS reason TEXT NOT NULL DEFAULT '';
    `);
  } else {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS vendors (
        uid TEXT PRIMARY KEY,
        cnic TEXT UNIQUE NOT NULL,
        cnic_display TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        phone TEXT NOT NULL,
        vendor_code TEXT NOT NULL,
        city_code TEXT NOT NULL,
        office_location TEXT NOT NULL,
        stock_100 INTEGER NOT NULL DEFAULT 0,
        stock_200 INTEGER NOT NULL DEFAULT 0,
        stock_300 INTEGER NOT NULL DEFAULT 0,
        total_issued INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS challans (
        id TEXT PRIMARY KEY,
        vendor_uid TEXT NOT NULL,
        vendor_name TEXT NOT NULL,
        vendor_code TEXT NOT NULL,
        vendor_phone TEXT NOT NULL,
        vendor_cnic TEXT NOT NULL,
        qty_100 INTEGER NOT NULL DEFAULT 0,
        qty_200 INTEGER NOT NULL DEFAULT 0,
        qty_300 INTEGER NOT NULL DEFAULT 0,
        rate_100 INTEGER NOT NULL DEFAULT 50,
        rate_200 INTEGER NOT NULL DEFAULT 100,
        rate_300 INTEGER NOT NULL DEFAULT 150,
        total_amount INTEGER NOT NULL,
        payment_method TEXT NOT NULL,
        transaction_id TEXT NOT NULL,
        sender_account TEXT NOT NULL,
        slip_image TEXT NOT NULL DEFAULT '',
        slip_meta_json TEXT NOT NULL DEFAULT '',
        note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        admin_note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS stamps (
        id TEXT PRIMARY KEY,
        vendor_uid TEXT NOT NULL,
        vendor_information TEXT NOT NULL,
        type TEXT NOT NULL,
        amount INTEGER NOT NULL,
        amount_in_words TEXT NOT NULL,
        description TEXT NOT NULL,
        applicant_name TEXT NOT NULL,
        applicant_cnic TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        relation_name TEXT NOT NULL,
        applicant_contact TEXT NOT NULL DEFAULT '',
        applicant_email TEXT NOT NULL DEFAULT '',
        agent TEXT NOT NULL,
        address TEXT NOT NULL,
        reason TEXT NOT NULL,
        issue_date_display TEXT NOT NULL,
        validity_date_display TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'valid',
        vendor_seq INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS email_senders (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL DEFAULT '',
        email TEXT UNIQUE NOT NULL,
        smtp_host TEXT NOT NULL DEFAULT 'smtp.gmail.com',
        smtp_port INTEGER NOT NULL DEFAULT 465,
        smtp_user TEXT NOT NULL,
        app_password_enc TEXT NOT NULL,
        daily_limit INTEGER NOT NULL DEFAULT 450,
        sent_today INTEGER NOT NULL DEFAULT 0,
        total_sent INTEGER NOT NULL DEFAULT 0,
        last_sent_date TEXT NOT NULL DEFAULT '',
        last_error TEXT NOT NULL DEFAULT '',
        last_used_at TEXT NOT NULL DEFAULT '',
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS email_logs (
        id TEXT PRIMARY KEY,
        template_type TEXT NOT NULL,
        to_email TEXT NOT NULL,
        from_email TEXT NOT NULL,
        subject TEXT NOT NULL,
        status TEXT NOT NULL,
        error_message TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS email_otps (
        id TEXT PRIMARY KEY,
        vendor_uid TEXT NOT NULL,
        purpose TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        used INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS active_sessions (
        user_key TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL,
        last_seen INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        tab_closing_at INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS remember_tokens (
        token_hash TEXT PRIMARY KEY,
        user_key TEXT NOT NULL,
        role TEXT NOT NULL,
        cnic_display TEXT NOT NULL,
        display_name TEXT NOT NULL DEFAULT '',
        expires_at INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS vendor_notifications (
        id TEXT PRIMARY KEY,
        vendor_uid TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'rate_update',
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        meta_json TEXT NOT NULL DEFAULT '',
        dismissed INTEGER NOT NULL DEFAULT 0,
        dismissed_at TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS amount_qr_codes (
        amount INTEGER PRIMARY KEY,
        qr_image TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS high_value_challans (
        id TEXT PRIMARY KEY,
        psid TEXT NOT NULL,
        vendor_uid TEXT NOT NULL,
        vendor_name TEXT NOT NULL,
        vendor_code TEXT NOT NULL,
        vendor_phone TEXT NOT NULL,
        vendor_cnic TEXT NOT NULL,
        stamp_type TEXT NOT NULL,
        head_of_account TEXT NOT NULL,
        district TEXT NOT NULL,
        tehsil TEXT NOT NULL,
        denomination INTEGER NOT NULL,
        amount_in_words TEXT NOT NULL,
        purpose TEXT NOT NULL,
        party_mode TEXT NOT NULL DEFAULT 'two-party',
        reason TEXT NOT NULL DEFAULT '',
        contract_amount INTEGER NOT NULL DEFAULT 0,
        property_address TEXT NOT NULL DEFAULT '',
        tendered_by TEXT NOT NULL,
        duty_paid_by TEXT NOT NULL DEFAULT 'First Party',
        agent_json TEXT NOT NULL DEFAULT '',
        first_party_json TEXT NOT NULL,
        second_party_json TEXT NOT NULL,
        payment_method TEXT NOT NULL DEFAULT '',
        transaction_id TEXT NOT NULL DEFAULT '',
        sender_account TEXT NOT NULL DEFAULT '',
        slip_image TEXT NOT NULL DEFAULT '',
        slip_meta_json TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'unpaid',
        stamp_id TEXT NOT NULL DEFAULT '',
        issued_at TEXT NOT NULL DEFAULT '',
        admin_note TEXT NOT NULL DEFAULT '',
        printed_on_display TEXT NOT NULL,
        valid_till_display TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_push_subscriptions (
        endpoint TEXT PRIMARY KEY,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        user_agent TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS stamp_issuance_logs (
        id TEXT PRIMARY KEY,
        log_date TEXT NOT NULL,
        issued_time_display TEXT NOT NULL,
        issued_at_display TEXT NOT NULL,
        vendor_uid TEXT NOT NULL,
        vendor_name TEXT NOT NULL,
        vendor_code TEXT NOT NULL,
        category TEXT NOT NULL,
        access_mode TEXT NOT NULL,
        stamp_id TEXT UNIQUE NOT NULL,
        challan_id TEXT NOT NULL DEFAULT '',
        psid TEXT NOT NULL DEFAULT '',
        amount INTEGER NOT NULL,
        party_mode TEXT NOT NULL DEFAULT 'low',
        purpose TEXT NOT NULL DEFAULT '',
        reason TEXT NOT NULL DEFAULT '',
        applicant_name TEXT NOT NULL DEFAULT '',
        applicant_cnic TEXT NOT NULL DEFAULT '',
        second_party_name TEXT NOT NULL DEFAULT '',
        payment_settled INTEGER NOT NULL DEFAULT 0,
        payment_settled_at TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS vendor_ledger_payments (
        id TEXT PRIMARY KEY,
        vendor_uid TEXT NOT NULL,
        vendor_name TEXT NOT NULL,
        vendor_code TEXT NOT NULL,
        amount_paid INTEGER NOT NULL,
        stamps_covered INTEGER NOT NULL DEFAULT 0,
        payment_method TEXT NOT NULL DEFAULT 'Cash',
        note TEXT NOT NULL DEFAULT '',
        linked_stamp_id TEXT NOT NULL DEFAULT '',
        paid_date TEXT NOT NULL,
        paid_time_display TEXT NOT NULL,
        paid_at_display TEXT NOT NULL,
        due_before INTEGER NOT NULL DEFAULT 0,
        balance_after INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
    `);

    const challanCols = await db.queryAll<{ name: string }>('PRAGMA table_info(challans)');
    const challanColNames = new Set(challanCols.map((c) => c.name));
    if (!challanColNames.has('rate_100')) {
      await db.execute('ALTER TABLE challans ADD COLUMN rate_100 INTEGER NOT NULL DEFAULT 50;');
    }
    if (!challanColNames.has('rate_200')) {
      await db.execute('ALTER TABLE challans ADD COLUMN rate_200 INTEGER NOT NULL DEFAULT 100;');
    }
    if (!challanColNames.has('rate_300')) {
      await db.execute('ALTER TABLE challans ADD COLUMN rate_300 INTEGER NOT NULL DEFAULT 150;');
    }
    if (!challanColNames.has('slip_meta_json')) {
      await db.execute("ALTER TABLE challans ADD COLUMN slip_meta_json TEXT NOT NULL DEFAULT '';");
    }

    const stampCols = await db.queryAll<{ name: string }>('PRAGMA table_info(stamps)');
    if (!stampCols.some((c) => c.name === 'vendor_seq')) {
      await db.execute('ALTER TABLE stamps ADD COLUMN vendor_seq INTEGER NOT NULL DEFAULT 0;');
    }

    const vendorCols = await db.queryAll<{ name: string }>('PRAGMA table_info(vendors)');
    const vendorColNames = new Set(vendorCols.map((c) => c.name));
    if (!vendorColNames.has('email')) {
      await db.execute("ALTER TABLE vendors ADD COLUMN email TEXT NOT NULL DEFAULT '';");
    }
    if (!vendorColNames.has('phone_norm')) {
      await db.execute("ALTER TABLE vendors ADD COLUMN phone_norm TEXT NOT NULL DEFAULT '';");
    }
    if (!vendorColNames.has('photo_image')) {
      await db.execute("ALTER TABLE vendors ADD COLUMN photo_image TEXT NOT NULL DEFAULT '';");
    }
    if (!vendorColNames.has('cnic_front_image')) {
      await db.execute("ALTER TABLE vendors ADD COLUMN cnic_front_image TEXT NOT NULL DEFAULT '';");
    }
    if (!vendorColNames.has('cnic_back_image')) {
      await db.execute("ALTER TABLE vendors ADD COLUMN cnic_back_image TEXT NOT NULL DEFAULT '';");
    }
    if (!vendorColNames.has('admin_note')) {
      await db.execute("ALTER TABLE vendors ADD COLUMN admin_note TEXT NOT NULL DEFAULT '';");
    }
    if (!vendorColNames.has('warning_message')) {
      await db.execute("ALTER TABLE vendors ADD COLUMN warning_message TEXT NOT NULL DEFAULT '';");
    }
    if (!vendorColNames.has('warning_at')) {
      await db.execute("ALTER TABLE vendors ADD COLUMN warning_at TEXT NOT NULL DEFAULT '';");
    }
    if (!vendorColNames.has('high_value_enabled')) {
      await db.execute('ALTER TABLE vendors ADD COLUMN high_value_enabled INTEGER NOT NULL DEFAULT 0;');
    }
    if (!vendorColNames.has('high_value_free_access')) {
      await db.execute('ALTER TABLE vendors ADD COLUMN high_value_free_access INTEGER NOT NULL DEFAULT 0;');
    }

    const logCols = await db.queryAll<{ name: string }>('PRAGMA table_info(stamp_issuance_logs)');
    const logColNames = new Set(logCols.map((c) => c.name));
    if (!logColNames.has('payment_settled')) {
      await db.execute('ALTER TABLE stamp_issuance_logs ADD COLUMN payment_settled INTEGER NOT NULL DEFAULT 0;');
    }
    if (!logColNames.has('payment_settled_at')) {
      await db.execute("ALTER TABLE stamp_issuance_logs ADD COLUMN payment_settled_at TEXT NOT NULL DEFAULT '';");
    }

    const hvCols = await db.queryAll<{ name: string }>('PRAGMA table_info(high_value_challans)');
    const hvColNames = new Set(hvCols.map((c) => c.name));
    if (!hvColNames.has('duty_paid_by')) {
      await db.execute(
        "ALTER TABLE high_value_challans ADD COLUMN duty_paid_by TEXT NOT NULL DEFAULT 'First Party';",
      );
    }
    if (!hvColNames.has('party_mode')) {
      await db.execute(
        "ALTER TABLE high_value_challans ADD COLUMN party_mode TEXT NOT NULL DEFAULT 'two-party';",
      );
    }
    if (!hvColNames.has('reason')) {
      await db.execute(
        "ALTER TABLE high_value_challans ADD COLUMN reason TEXT NOT NULL DEFAULT '';",
      );
    }
  }

  // Secondary indexes to keep queries fast as records grow
  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_challans_vendor_created ON challans (vendor_uid, created_at);
    CREATE INDEX IF NOT EXISTS idx_challans_status_created ON challans (status, created_at);
    CREATE INDEX IF NOT EXISTS idx_hv_challans_vendor_created ON high_value_challans (vendor_uid, created_at);
    CREATE INDEX IF NOT EXISTS idx_hv_challans_status_created ON high_value_challans (status, created_at);
    CREATE INDEX IF NOT EXISTS idx_hv_challans_psid ON high_value_challans (psid);
    CREATE INDEX IF NOT EXISTS idx_stamps_vendor_created ON stamps (vendor_uid, created_at);
    CREATE INDEX IF NOT EXISTS idx_stamps_created ON stamps (created_at);
    CREATE INDEX IF NOT EXISTS idx_vendor_notif_uid_dismissed ON vendor_notifications (vendor_uid, dismissed);
    CREATE INDEX IF NOT EXISTS idx_email_otps_uid_purpose ON email_otps (vendor_uid, purpose);
    CREATE INDEX IF NOT EXISTS idx_email_logs_created ON email_logs (created_at);
    CREATE INDEX IF NOT EXISTS idx_stamp_logs_date ON stamp_issuance_logs (log_date, created_at);
    CREATE INDEX IF NOT EXISTS idx_stamp_logs_vendor_date ON stamp_issuance_logs (vendor_uid, log_date);
    CREATE INDEX IF NOT EXISTS idx_vendor_ledger_vendor_created ON vendor_ledger_payments (vendor_uid, created_at);
  `);

  // Backfill phone_norm for existing vendor rows
  const unnormVendors = await db.queryAll<{ uid: string; phone: string }>(
    "SELECT uid, phone FROM vendors WHERE phone_norm = '' AND phone != ''",
  );
  for (const uv of unnormVendors) {
    const norm = String(uv.phone || '').replace(/\D/g, '').slice(-10);
    if (norm) {
      await db.execute('UPDATE vendors SET phone_norm = ? WHERE uid = ?', [norm, uv.uid]);
    }
  }

  // Backfill sequential serial numbers per vendor if any existing rows have 0
  const unsequencedStamps = await db.queryAll<{ id: string; vendor_uid: string }>(
    'SELECT id, vendor_uid FROM stamps WHERE vendor_seq = 0 ORDER BY created_at ASC',
  );
  if (unsequencedStamps.length > 0) {
    const seqByVendor = new Map<string, number>();
    const maxRows = await db.queryAll<{ vendor_uid: string; max_seq: number }>(
      'SELECT vendor_uid, COALESCE(MAX(vendor_seq), 0) AS max_seq FROM stamps GROUP BY vendor_uid',
    );
    for (const r of maxRows) {
      seqByVendor.set(String(r.vendor_uid), Number(r.max_seq) || 0);
    }
    for (const row of unsequencedStamps) {
      const nextSeq = (seqByVendor.get(row.vendor_uid) || 0) + 1;
      seqByVendor.set(row.vendor_uid, nextSeq);
      await db.execute('UPDATE stamps SET vendor_seq = ? WHERE id = ?', [nextSeq, row.id]);
    }
  }

  // Ensure every existing low-value and issued high-value stamp is present in the daily log
  await backfillStampIssuanceLogs(db);
}

export async function getOrCreateSettingSecret(db: DbClient, key: string): Promise<string> {
  const row = await db.queryOne<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  if (row?.value) {
    return row.value;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  await db.execute(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING',
    [key, generated],
  );
  const reread = await db.queryOne<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return reread?.value || generated;
}

export async function createDbClient(): Promise<DbClient> {
  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (databaseUrl) {
    const pgClient = new PostgresClient(databaseUrl);
    await initSchema(pgClient);
    return pgClient;
  }

  const { DatabaseSync } = await import('node:sqlite');
  const dataDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const dbPath = path.join(dataDir, 'estamp.db');
  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec('PRAGMA journal_mode = WAL;');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const client = new SqliteClient(sqlite);
  await initSchema(client);
  return client;
}
