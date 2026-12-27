import { namespace } from "./sessions";

let connection: Promise<IDBDatabase> | undefined;
function database() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(namespace + ":workstation", 1);
    open.onupgradeneeded = () => {
      for (const name of ["drafts", "records", "objects", "meta"])
        open.result.createObjectStore(name);
    };
    open.onblocked = () => reject(new Error("Close other workstation tabs"));
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      open.result.onversionchange = () => {
        open.result.close();
        connection = undefined;
      };
      resolve(open.result);
    };
  }).catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

export async function transact<T>(
  stores: string[],
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction, done: (result: T) => void) => void,
) {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let value: T;
    tx.oncomplete = () => resolve(value);
    tx.onabort = () => reject(tx.error ?? new Error("Transaction aborted"));
    try {
      run(tx, (result) => {
        value = result;
      });
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}
