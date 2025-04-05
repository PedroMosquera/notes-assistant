import { test } from "node:test";
import assert from "node:assert/strict";
import { activeConversation, deleteConversation, selectConversation, setMessages, startConversation } from "../src/conversations.js";
import { LIST_KEY, loadConversations } from "../src/storage.js";
import { afterStorageEvent, persist } from "../src/sync.js";

const user = (content) => ({ role: "user", content });
const assistant = (content) => ({ role: "assistant", content });
const turns = (n) => Array.from({ length: n }, (_, i) => (i % 2 ? assistant(`a${i}`) : user(`q${i}`)));

// One localStorage shared by the tabs, which tells the other tabs of each
// change the way the browser's storage event does.
function browser() {
  const data = new Map();
  const tabs = [];
  let time = 0;
  let ids = 0;
  const options = (tab) => ({ busy: tab.busy, newId: () => `n${++ids}`, now: ++time });
  const storage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      if (data.get(k) === String(v)) return;
      data.set(k, String(v));
      for (const t of tabs) if (t !== storage.writer) t.pending = true;
    },
    removeItem: (k) => data.delete(k),
  };
  const open = () => {
    const tab = { busy: false, pending: false, lib: loadConversations(storage, options({})) };
    // The page saves whenever its state is replaced by a new one, as the
    // effect on the library does, so a save that changes the state saves again.
    tab.save = () => {
      storage.writer = tab;
      for (let i = 0; i < 5; i += 1) {
        const next = persist(tab.lib, storage, options(tab)).lib;
        if (next === tab.lib) break;
        tab.lib = next;
      }
      storage.writer = null;
    };
    tab.change = (reduce) => ((tab.lib = reduce(tab.lib, ++time)), tab.save());
    tab.hear = () => {
      tab.pending = false;
      const next = afterStorageEvent(tab.lib, storage, options(tab));
      if (next !== tab.lib) (tab.lib = next), tab.save();
    };
    tabs.push(tab);
    return tab;
  };
  // Lets every tab handle the events it got until none are left.
  const settle = () => {
    for (let round = 0; round < 10 && tabs.some((t) => t.pending); round += 1) for (const t of tabs) if (t.pending) t.hear();
    assert.ok(!tabs.some((t) => t.pending), "the tabs keep writing");
  };
  const stored = () => loadConversations(storage, { newId: () => "none", now: 0 });
  return { open, settle, stored, data };
}

const count = (lib, id) => lib.items.find((c) => c.id === id)?.messages.length;

test("two tabs on the same conversation: turns added in one are not undone by the other", () => {
  const b = browser();
  const tabA = b.open();
  tabA.change((lib, now) => setMessages(lib, turns(2), now));
  const x = tabA.lib.activeId;
  const tabB = b.open();
  assert.equal(tabB.lib.activeId, x);
  tabA.change((lib, now) => setMessages(lib, turns(4), now));
  b.settle();
  tabA.change((lib, now) => setMessages(startConversation(lib, "z", now), [user("z")], now));
  b.settle();
  assert.equal(count(b.stored(), x), 4);
  assert.equal(count(tabA.lib, x), 4);
  assert.equal(count(tabB.lib, x), 4);
  assert.equal(activeConversation(tabB.lib).messages.length, 4, "the open conversation follows the newer copy");
});

test("what another tab changes while a reply arrives here holds after the reply ends", () => {
  const b = browser();
  const tabA = b.open();
  tabA.change((lib, now) => setMessages(lib, turns(2), now));
  const x = tabA.lib.activeId;
  tabA.change((lib, now) => setMessages(startConversation(lib, "y", now), turns(2), now));
  const tabB = b.open();
  assert.equal(tabB.lib.activeId, "y");
  tabB.busy = true;
  tabA.change((lib, now) => setMessages(startConversation(selectConversation(deleteConversation(lib, x, "unused", now), "y"), "w", now), [user("w")], now));
  b.settle();
  assert.deepEqual(activeConversation(tabB.lib).messages, turns(2), "the open conversation is left alone while busy");
  assert.deepEqual(tabB.lib.items.map((c) => c.id).sort(), ["w", "y"], "the other changes show at once");
  tabB.busy = false;
  tabB.change((lib, now) => setMessages(lib, turns(4), now));
  b.settle();
  const stored = b.stored();
  assert.deepEqual(stored.items.map((c) => c.id).sort(), ["w", "y"]);
  assert.equal(count(stored, "y"), 4);
  assert.deepEqual(tabA.lib.items.map((c) => c.id).sort(), ["w", "y"]);
});

test("a conversation deleted in one tab goes from the tab that has it open, which gets a blank one", () => {
  const b = browser();
  const tabA = b.open();
  tabA.change((lib, now) => setMessages(lib, turns(2), now));
  const x = tabA.lib.activeId;
  const tabB = b.open();
  tabA.change((lib, now) => deleteConversation(lib, x, "fresh", now));
  b.settle();
  assert.notEqual(tabB.lib.activeId, x);
  assert.deepEqual(activeConversation(tabB.lib).messages, []);
  assert.equal(count(b.stored(), x), undefined);
  assert.ok(b.data.has(LIST_KEY));
});

// The storage event reaches a tab some time after the write, and the tab can
// save something of its own first.
test("a tab that saves before it hears of a change takes the change in", () => {
  const b = browser();
  const tabA = b.open();
  tabA.change((lib, now) => setMessages(lib, turns(2), now));
  const x = tabA.lib.activeId;
  const tabB = b.open();
  tabB.change((lib, now) => setMessages(startConversation(lib, "y", now), [user("y")], now));
  b.settle();
  tabA.change((lib, now) => setMessages(lib, turns(4), now));
  tabB.change((lib, now) => setMessages(lib, turns(2), now));
  assert.equal(count(tabB.lib, x), 4);
  b.settle();
  assert.equal(count(b.stored(), x), 4);
  assert.equal(count(b.stored(), "y"), 2);
});

test("a conversation the storage had no room for leaves the tab too, and is remembered as deleted", () => {
  const data = new Map();
  const storage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      if (String(v).length > 700) throw new DOMException("full", "QuotaExceededError");
      data.set(k, String(v));
    },
    removeItem: (k) => data.delete(k),
  };
  const lib = {
    activeId: "new",
    items: [
      { id: "new", title: "n", messages: [user("n".repeat(200))], updatedAt: 3 },
      { id: "old", title: "o", messages: [user("o".repeat(200))], updatedAt: 1 },
      { id: "mid", title: "m", messages: [user("m".repeat(200))], updatedAt: 2 },
    ],
    deleted: [],
  };
  const { lib: next, failed } = persist(lib, storage, { busy: false, newId: () => "x", now: 9 });
  assert.equal(failed, false);
  assert.deepEqual(next.items.map((c) => c.id), ["new", "mid"]);
  assert.deepEqual(next.deleted, [{ id: "old", at: 9 }]);
});
