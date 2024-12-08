import { test } from "node:test";
import assert from "node:assert/strict";
import { UNTITLED, activeConversation, deleteConversation, emptyState, selectConversation, setMessages, startConversation, titleFrom } from "../src/conversations.js";

const user = (content) => ({ role: "user", content });
const assistant = (content) => ({ role: "assistant", content });

test("the title is the first question", () => {
  assert.equal(titleFrom([user("When do we fly to Lisbon?"), assistant("Friday."), user("And back?")]), "When do we fly to Lisbon?");
});

test("whitespace in the question is collapsed, so a pasted block reads as one line", () => {
  assert.equal(titleFrom([user("  When   do we\n\nfly\tback? ")]), "When do we fly back?");
});

test("a long question is cut at a word with three dots, within 40 characters", () => {
  const title = titleFrom([user("How long do I bake the sourdough loaf in the Dutch oven at high heat")]);
  assert.equal(title, "How long do I bake the sourdough loaf...");
  assert.ok(title.length <= 40);
  assert.equal(titleFrom([user("x".repeat(100))]), `${"x".repeat(37)}...`);
});

test("a question of exactly 40 characters is kept whole", () => {
  const text = "a".repeat(39) + "b";
  assert.equal(titleFrom([user(text)]), text);
});

test("a conversation with no question has the untitled name", () => {
  assert.equal(titleFrom([]), UNTITLED);
  assert.equal(titleFrom([assistant("hello")]), UNTITLED);
  assert.equal(titleFrom([user("   ")]), UNTITLED);
});

test("a surrogate pair is not cut in half", () => {
  const title = titleFrom([user(`${"x".repeat(30)}${"\u{1F600}".repeat(20)}`)]);
  assert.equal(title, `${"x".repeat(30)}${"\u{1F600}".repeat(7)}...`);
});

const ids = (state) => state.items.map((c) => c.id);

test("starts with one empty conversation that is the active one", () => {
  const state = emptyState("a", 100);
  assert.deepEqual(state, { activeId: "a", items: [{ id: "a", title: UNTITLED, messages: [], updatedAt: 100 }] });
  assert.equal(activeConversation(state).id, "a");
});

test("saving messages titles the active conversation, stamps it and puts it first", () => {
  let state = emptyState("a", 1);
  state = setMessages(state, [user("first question")], 2);
  state = startConversation(state, "b", 3);
  state = setMessages(state, [user("second question")], 4);
  state = selectConversation(state, "a");
  state = setMessages(state, [user("first question"), assistant("yes")], 5);
  assert.deepEqual(ids(state), ["a", "b"]);
  assert.deepEqual(state.items[0], { id: "a", title: "first question", messages: [user("first question"), assistant("yes")], updatedAt: 5 });
  assert.equal(state.activeId, "a");
});

test("a new conversation goes first and becomes active, unless the active one is still empty", () => {
  let state = emptyState("a", 1);
  assert.equal(startConversation(state, "b", 2), state);
  state = setMessages(state, [user("q")], 3);
  state = startConversation(state, "b", 4);
  assert.deepEqual([ids(state), state.activeId], [["b", "a"], "b"]);
  assert.deepEqual(activeConversation(state).messages, []);
});

test("selecting switches the active conversation, and an unknown id changes nothing", () => {
  let state = setMessages(emptyState("a", 1), [user("q")], 2);
  state = startConversation(state, "b", 3);
  const picked = selectConversation(state, "a");
  assert.equal(picked.activeId, "a");
  assert.deepEqual(ids(picked), ["b", "a"]);
  assert.equal(selectConversation(state, "nope"), state);
});

test("deleting a conversation that is not active keeps the active one", () => {
  let state = setMessages(emptyState("a", 1), [user("q")], 2);
  state = startConversation(state, "b", 3);
  const after = deleteConversation(state, "a", "x", 4);
  assert.deepEqual([ids(after), after.activeId], [["b"], "b"]);
  let three = setMessages(emptyState("a", 1), [user("q")], 2);
  three = setMessages(startConversation(three, "b", 3), [user("r")], 4);
  three = selectConversation(startConversation(three, "c", 5), "a");
  const kept = deleteConversation(three, "b", "x", 6);
  assert.deepEqual([ids(kept), kept.activeId], [["c", "a"], "a"]);
});

test("deleting the active conversation activates the newest of the rest, or starts an empty one", () => {
  let state = setMessages(emptyState("a", 1), [user("q")], 2);
  state = startConversation(state, "b", 3);
  state = setMessages(state, [user("r")], 4);
  state = startConversation(state, "c", 5);
  const afterC = deleteConversation(state, "c", "x", 6);
  assert.deepEqual([ids(afterC), afterC.activeId], [["b", "a"], "b"]);
  const last = deleteConversation(emptyState("a", 1), "a", "x", 7);
  assert.deepEqual(last, emptyState("x", 7));
  assert.equal(deleteConversation(state, "nope", "x", 8), state);
});

test("the reducers never change the state they are given", () => {
  const state = Object.freeze({ activeId: "a", items: Object.freeze([Object.freeze({ id: "a", title: UNTITLED, messages: Object.freeze([]), updatedAt: 1 })]) });
  setMessages(state, [user("q")], 2);
  startConversation(state, "b", 2);
  deleteConversation(state, "a", "x", 2);
  selectConversation(state, "a");
});
