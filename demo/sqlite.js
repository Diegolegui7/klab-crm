// Reemplazo de node:sqlite sobre sql.js, solo para la demo del navegador.
let SQL; export const init = async (load, wasm) => { SQL = await load({ locateFile: () => wasm }); };
export class DatabaseSync {
  constructor() { this.db = new SQL.Database(); }
  exec(s) { this.db.exec(s); }
  prepare(sql) {
    const st = this.db.prepare(sql), db = this.db;
    const bind = a => { st.reset(); const o = a[0] && typeof a[0] === 'object' ? Object.fromEntries(Object.entries(a[0]).map(([k, v]) => [':' + k, v])) : a; if (Array.isArray(o) ? o.length : Object.keys(o).length) st.bind(o); };
    return {
      get(...a) { bind(a); const r = st.step() ? st.getAsObject() : undefined; st.reset(); return r; },
      all(...a) { bind(a); const r = []; while (st.step()) r.push(st.getAsObject()); st.reset(); return r; },
      run(...a) { bind(a); st.step(); st.reset(); return { changes: db.getRowsModified(), lastInsertRowid: db.exec('SELECT last_insert_rowid()')[0].values[0][0] }; },
    };
  }
}
