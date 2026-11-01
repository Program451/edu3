'use strict';
const { DatabaseSync, backup } = require('node:sqlite');
// Compatibility layer for the existing SQL queries; no native addon build.
module.exports = class Database {
  constructor(file, options = {}) {
    this.file = file;
    this.cloud = !!options.syncUrl;
    this.libsql = this.cloud || options.engine === 'libsql';
    if (this.libsql) {
      if (options.readonly) throw new Error('Use the local SQLite driver to inspect a read-only snapshot');
      const Libsql = require('libsql');
      this.connection = new Libsql(file, this.cloud ? {
        syncUrl: options.syncUrl, authToken: options.authToken,
        readYourWrites: true, offline: false
      } : { timeout: 5000 });
      // Fail startup if the primary cannot be reached. Never create a replacement
      // empty local database or acknowledge offline-only writes in cloud mode.
      if (this.cloud) this.connection.sync();
    } else {
      this.connection = new DatabaseSync(file, { readOnly: !!options.readonly, timeout: 5000 });
    }
    this.depth = 0;
  }
  exec(sql) { return this.connection.exec(sql); }
  pragma(sql) { return this.connection.prepare(`PRAGMA ${sql}`).all(); }
  prepare(sql) {
    const statement = this.connection.prepare(sql);
    const normalize = value => value === undefined ? null : typeof value === 'boolean' ? Number(value) : value;
    return Object.fromEntries(['all', 'get', 'run'].map(method => [method, (...args) => {
      const params = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
      const result = statement[method](...params.map(normalize));
      if (!this.libsql || method === 'run') return result;
      const row = value => {
        if (value == null) return value;
        const { _metadata, ...columns } = value;
        return columns;
      };
      return method === 'all' ? result.map(row) : row(result);
    }]));
  }
  transaction(fn) {
    return (...args) => {
      const level = this.depth++;
      const point = `edu_tx_${level}`;
      try {
        this.exec(level ? `SAVEPOINT ${point}` : 'BEGIN IMMEDIATE');
        const result = fn(...args);
        this.exec(level ? `RELEASE ${point}` : 'COMMIT');
        return result;
      } catch (error) {
        try { this.exec(level ? `ROLLBACK TO ${point}; RELEASE ${point}` : 'ROLLBACK'); } catch {}
        throw error;
      } finally { this.depth--; }
    };
  }
  async backup(file) {
    if (!this.libsql) return backup(this.connection, file);
    if (this.cloud) this.connection.sync();
    // libsql.backup is not implemented. Its embedded replica is SQLite-compatible;
    // the native online backup API reads a consistent snapshot including its WAL.
    const snapshot = new DatabaseSync(this.file, { readOnly: true, timeout: 5000 });
    try { return await backup(snapshot, file); } finally { snapshot.close(); }
  }
  close() { this.connection.close(); }
};
