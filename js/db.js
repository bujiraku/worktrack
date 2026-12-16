/**
 * WorkTrack - IndexedDB layer
 * Provides a small promise-based wrapper around IndexedDB.
 */

export const DB_NAME = 'worktrack_db';
export const DB_VERSION = 1;

export const STORES = [
  'tasks',
  'subtasks',
  'projects',
  'documents',
  'doc_checklists',
  'students',
  'followups',
  'communications',
  'events',
  'recurring',
  'activity',
  'categories',
  'settings',
  'reviews'
];

let dbInstance = null;

export function openDB() {
  if (dbInstance) return Promise.resolve(dbInstance);

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains('tasks')) {
        const s = db.createObjectStore('tasks', { keyPath: 'id' });
        s.createIndex('status', 'status', { unique: false });
        s.createIndex('dueDate', 'dueDate', { unique: false });
        s.createIndex('projectId', 'projectId', { unique: false });
        s.createIndex('studentId', 'studentId', { unique: false });
        s.createIndex('documentId', 'documentId', { unique: false });
        s.createIndex('categoryId', 'categoryId', { unique: false });
        s.createIndex('createdAt', 'createdAt', { unique: false });
        s.createIndex('archivedAt', 'archivedAt', { unique: false });
      }

      if (!db.objectStoreNames.contains('subtasks')) {
        const s = db.createObjectStore('subtasks', { keyPath: 'id' });
        s.createIndex('taskId', 'taskId', { unique: false });
      }

      if (!db.objectStoreNames.contains('projects')) {
        const s = db.createObjectStore('projects', { keyPath: 'id' });
        s.createIndex('status', 'status', { unique: false });
        s.createIndex('createdAt', 'createdAt', { unique: false });
      }

      if (!db.objectStoreNames.contains('documents')) {
        const s = db.createObjectStore('documents', { keyPath: 'id' });
        s.createIndex('status', 'status', { unique: false });
        s.createIndex('studentId', 'studentId', { unique: false });
        s.createIndex('projectId', 'projectId', { unique: false });
        s.createIndex('createdAt', 'createdAt', { unique: false });
      }

      if (!db.objectStoreNames.contains('doc_checklists')) {
        const s = db.createObjectStore('doc_checklists', { keyPath: 'id' });
        s.createIndex('documentId', 'documentId', { unique: false });
      }

      if (!db.objectStoreNames.contains('students')) {
        const s = db.createObjectStore('students', { keyPath: 'id' });
        s.createIndex('status', 'status', { unique: false });
        s.createIndex('companyName', 'companyName', { unique: false });
        s.createIndex('createdAt', 'createdAt', { unique: false });
      }

      if (!db.objectStoreNames.contains('followups')) {
        const s = db.createObjectStore('followups', { keyPath: 'id' });
        s.createIndex('status', 'status', { unique: false });
        s.createIndex('nextFollowUpDate', 'nextFollowUpDate', { unique: false });
        s.createIndex('relatedTaskId', 'relatedTaskId', { unique: false });
        s.createIndex('createdAt', 'createdAt', { unique: false });
      }

      if (!db.objectStoreNames.contains('communications')) {
        const s = db.createObjectStore('communications', { keyPath: 'id' });
        s.createIndex('followupId', 'followupId', { unique: false });
        s.createIndex('date', 'date', { unique: false });
      }

      if (!db.objectStoreNames.contains('events')) {
        const s = db.createObjectStore('events', { keyPath: 'id' });
        s.createIndex('date', 'date', { unique: false });
        s.createIndex('createdAt', 'createdAt', { unique: false });
      }

      if (!db.objectStoreNames.contains('recurring')) {
        const s = db.createObjectStore('recurring', { keyPath: 'id' });
        s.createIndex('isActive', 'isActive', { unique: false });
        s.createIndex('nextOccurrence', 'nextOccurrence', { unique: false });
      }

      if (!db.objectStoreNames.contains('activity')) {
        const s = db.createObjectStore('activity', { keyPath: 'id' });
        s.createIndex('timestamp', 'timestamp', { unique: false });
        s.createIndex('entityType', 'entityType', { unique: false });
        s.createIndex('action', 'action', { unique: false });
      }

      if (!db.objectStoreNames.contains('categories')) {
        db.createObjectStore('categories', { keyPath: 'id' });
      }

      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }

      if (!db.objectStoreNames.contains('reviews')) {
        const s = db.createObjectStore('reviews', { keyPath: 'id' });
        s.createIndex('date', 'date', { unique: false });
        s.createIndex('type', 'type', { unique: false });
      }
    };

    request.onsuccess = (event) => {
      dbInstance = event.target.result;
      dbInstance.onversionchange = () => {
        dbInstance.close();
        dbInstance = null;
      };
      resolve(dbInstance);
    };

    request.onerror = () => reject(request.error);
    request.onblocked = () => console.warn('IndexedDB open blocked');
  });
}

async function getDB() {
  if (!dbInstance) await openDB();
  return dbInstance;
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}

function reqToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function dbGet(storeName, key) {
  const db = await getDB();
  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  return reqToPromise(store.get(key));
}

export async function dbGetAll(storeName) {
  const db = await getDB();
  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  return reqToPromise(store.getAll());
}

export async function dbPut(storeName, value) {
  const db = await getDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(value);
  await txDone(tx);
  return value;
}

export async function dbAdd(storeName, value) {
  const db = await getDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).add(value);
  await txDone(tx);
  return value;
}

export async function dbDelete(storeName, key) {
  const db = await getDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(key);
  await txDone(tx);
}

export async function dbBulkPut(storeName, items) {
  if (!items || items.length === 0) return;
  const db = await getDB();
  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  for (const item of items) store.put(item);
  await txDone(tx);
}

export async function dbBulkDelete(storeName, keys) {
  if (!keys || keys.length === 0) return;
  const db = await getDB();
  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  for (const key of keys) store.delete(key);
  await txDone(tx);
}

export async function dbClear(storeName) {
  const db = await getDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).clear();
  await txDone(tx);
}

export async function dbGetAllByIndex(storeName, indexName, value) {
  const db = await getDB();
  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  const index = store.index(indexName);
  return reqToPromise(index.getAll(value));
}

export async function dbCount(storeName) {
  const db = await getDB();
  const tx = db.transaction(storeName, 'readonly');
  return reqToPromise(tx.objectStore(storeName).count());
}

export async function dbClearMany(storeNames) {
  const db = await getDB();
  const tx = db.transaction(storeNames, 'readwrite');
  for (const name of storeNames) tx.objectStore(name).clear();
  await txDone(tx);
}

export async function dbExportAll() {
  const data = {};
  for (const name of STORES) {
    data[name] = await dbGetAll(name);
  }
  return data;
}

export async function dbImportAll(data, mode = 'merge') {
  const db = await getDB();
  const validStores = STORES.filter((name) => Array.isArray(data[name]));
  if (validStores.length === 0) throw new Error('No valid store data found in backup.');

  const tx = db.transaction(STORES, 'readwrite');
  if (mode === 'replace') {
    for (const name of STORES) tx.objectStore(name).clear();
  }
  for (const name of validStores) {
    const store = tx.objectStore(name);
    for (const item of data[name]) {
      if (item && typeof item === 'object') {
        // Ensure key exists for settings store
        if (name === 'settings' && item.key) store.put(item);
        else if (name !== 'settings' && item.id) store.put(item);
        else if (name === 'settings') store.put(item); // allow anyway
        else store.put(item);
      }
    }
  }
  await txDone(tx);
}
