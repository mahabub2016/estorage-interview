# Playwright + TypeScript Cookbook

A practical reference for the SolarView EMS test suite — written for someone new to TypeScript and Playwright. Use this alongside the inline comments in the spec files.

---

## Table of Contents

1. [What is a Promise?](#1-what-is-a-promise)
2. [Promise states](#2-promise-states)
3. [Creating a Promise](#3-creating-a-promise)
4. [Consuming a Promise: async/await vs .then()](#4-consuming-a-promise)
5. [Error handling](#5-error-handling)
6. [TypeScript typing for Promises](#6-typescript-typing)
7. [Parallel Promise methods](#7-parallel-promise-methods)
8. [async functions always return a Promise](#8-async-functions-always-return-a-promise)
9. [Common mistakes](#9-common-mistakes)
10. [Best practices checklist](#10-best-practices-checklist)
11. [Interview Q&A](#11-interview-qa)
12. [Playwright patterns used in this project](#12-playwright-patterns-in-this-project)

---

## 1. What is a Promise?

A **Promise** is an object that represents the eventual result of an asynchronous operation — something that takes time and isn't available yet.

**Real-world analogy:** When you order food at a restaurant, the waiter gives you a ticket immediately. You don't wait at the counter — you go sit down. When the food is ready, the waiter brings it to you. The ticket is the Promise. You can do other things while waiting. When it resolves you get the food (value). If the kitchen catches fire, you get an error (rejection).

```typescript
// Synchronous — result is available immediately
const name = 'Alice';                   // name is a string right now

// Asynchronous — result arrives later
const userPromise = fetchUser('123');   // userPromise is a Promise<User> right now
                                        // the actual User will arrive later
```

---

## 2. Promise States

A Promise is always in exactly one of three states:

| State | Meaning | What `await` does |
|---|---|---|
| **pending** | Operation in progress | Pauses until it settles |
| **fulfilled** | Succeeded — has a value | Returns the value |
| **rejected** | Failed — has an error | Throws the error |

Once a Promise is fulfilled or rejected it is **settled** — its state never changes. Calling `resolve()` or `reject()` a second time has no effect.

```typescript
// You can inspect a Promise's state conceptually:
const p = new Promise<string>((resolve) => {
  setTimeout(() => resolve('done'), 1000);
});
// Right now: p is PENDING
// After 1 second: p is FULFILLED with value 'done'
```

---

## 3. Creating a Promise

### The Promise constructor — for wrapping callback-based APIs

Many older Node.js libraries (like the `mqtt` package in this project) use callbacks instead of Promises. You wrap them to make them `await`-able:

```typescript
function connectToMqtt(url: string): Promise<MqttClient> {
  return new Promise((resolve, reject) => {
    //                 ↑           ↑
    //           success fn    failure fn
    //           (call once)   (call once)

    const client = mqtt.connect(url);

    client.on('connect', () => {
      resolve(client);    // ← success: await will return `client`
    });

    client.on('error', (err) => {
      reject(err);        // ← failure: await will throw `err`
    });
  });
}

// Usage:
const client = await connectToMqtt('mqtt://localhost:1883');
```

**Rules for the Promise constructor:**
- Call `resolve(value)` exactly once when the operation succeeds
- Call `reject(error)` exactly once when it fails
- Only the first call matters — subsequent calls are silently ignored
- Always add error handlers (`.on('error', reject)`) to avoid unhandled rejections

### Shorthand helpers (no constructor needed)

```typescript
// Immediately fulfilled Promise
const p1 = Promise.resolve('hello');        // Promise<string> fulfilled with 'hello'

// Immediately rejected Promise
const p2 = Promise.reject(new Error('oops')); // Promise<never> rejected

// Async function returns a Promise automatically
async function getGreeting(): Promise<string> {
  return 'hello';   // JS wraps this in Promise.resolve('hello')
}
```

---

## 4. Consuming a Promise

There are two styles. **Pick one and be consistent within a function.**

### Style A: async / await (preferred)

Reads like synchronous code. Easier to debug, step through, and read.

```typescript
async function loadUserData(id: string): Promise<void> {
  const user = await fetchUser(id);       // pauses here until fetchUser resolves
  const posts = await fetchPosts(id);     // pauses here until fetchPosts resolves
  console.log(user.name, posts.length);
}
```

### Style B: .then() / .catch() / .finally()

Useful for short transformation chains. Can feel cleaner when chaining multiple steps on the same value.

```typescript
fetchUser(id)
  .then((user) => user.name.toUpperCase())   // transform the value
  .then((name) => console.log(name))          // use the transformed value
  .catch((err) => console.error(err))         // handle any error in the chain
  .finally(() => console.log('done'));         // always runs, regardless
```

### When to use which

| Situation | Recommended style |
|---|---|
| Most test code | `async/await` |
| Simple single `.then()` transform | Either |
| Chaining 3+ transformations without intermediate variables | `.then()` chain |
| Error handling | `try/catch` with `async/await` |
| Mixing with `Promise.all` results | `async/await` (more readable) |

### Do NOT mix styles in the same function

```typescript
// BAD — confusing hybrid
async function mixed() {
  const result = await fetch(url).then(r => r.json());  // mixing both
}

// GOOD — pure async/await
async function clean() {
  const response = await fetch(url);
  const result = await response.json();
  return result;
}
```

---

## 5. Error Handling

### With async/await — use try/catch

```typescript
async function safeLoad(id: string): Promise<User | null> {
  try {
    const user = await fetchUser(id);
    return user;
  } catch (err: unknown) {
    //             ↑
    //   TypeScript types caught errors as `unknown` (not `any`)
    //   You must narrow the type before using properties

    if (err instanceof Error) {
      console.error('Failed to load user:', err.message);
    }
    return null;
  } finally {
    // optional: always runs (use for cleanup like closing connections)
    closeConnection();
  }
}
```

### With .then() — use .catch()

```typescript
fetchUser(id)
  .then(processUser)
  .catch((err) => {
    console.error('Error:', err);
  });
```

### The golden rule

**Always handle rejection.** An unhandled Promise rejection:
- In Node.js: crashes the process (or prints an ugly warning)
- In tests: fails the test with a cryptic `UnhandledPromiseRejection` error instead of a clear assertion failure

```typescript
// BAD — rejection is silently ignored if fetchUser fails
const user = fetchUser(id);   // no await, no .catch()

// GOOD
try {
  const user = await fetchUser(id);
} catch (err) {
  handleError(err);
}
```

---

## 6. TypeScript Typing

### Always type your Promises

```typescript
// BAD — lose type safety inside the Promise
function getData(): Promise<any> { ... }

// GOOD — TypeScript knows the shape of the result
function getData(): Promise<{ id: string; name: string }> { ... }

// GOOD — use an interface
interface SiteData {
  siteId: string;
  powerOutput: number;
  batterySOC: number;
}
function getTelemetry(): Promise<SiteData> { ... }
```

### Common Promise types

| Type | When to use |
|---|---|
| `Promise<void>` | Operation completes but returns no value (e.g. connect, subscribe) |
| `Promise<string>` | Returns a text value |
| `Promise<number>` | Returns a numeric value |
| `Promise<boolean>` | Returns true/false |
| `Promise<T[]>` | Returns an array of T |
| `Promise<T \| null>` | Returns T or null (operation might find nothing) |
| `Promise<any>` | Avoid — disables type checking. Use as a last resort. |

### Typing the error in catch

```typescript
// TypeScript 4.0+ types caught errors as `unknown` (safer than `any`)
try {
  await riskyOperation();
} catch (err: unknown) {
  // Must narrow the type before using it:
  if (err instanceof Error) {
    console.error(err.message);   // safe — TypeScript knows .message exists
  } else {
    console.error(String(err));   // fallback for non-Error rejections
  }
}
```

---

## 7. Parallel Promise Methods

### Promise.all — all must succeed

Runs all Promises in parallel. Waits for ALL to fulfil. **Fails fast** on the first rejection.

```typescript
// Sequential (slow — waits for each before starting the next)
const user  = await getUser(id);
const posts = await getPosts(id);   // only starts after getUser finishes

// Parallel (fast — both start at the same time)
const [user, posts] = await Promise.all([getUser(id), getPosts(id)]);

// If either rejects, Promise.all rejects immediately
```

**Use when:** you need ALL results AND all must succeed.

### Promise.allSettled — collect all outcomes

Runs all in parallel. **Never rejects** — waits for every Promise to settle regardless of success or failure.

```typescript
const results = await Promise.allSettled([op1(), op2(), op3()]);

for (const result of results) {
  if (result.status === 'fulfilled') {
    console.log('Success:', result.value);
  } else {
    console.error('Failed:', result.reason);
  }
}
```

**Use when:** you want results from all operations even if some fail (e.g. checking multiple APIs, running multiple cleanup tasks).

### Promise.race — first to settle wins

Returns the result of whichever Promise settles first — fulfilled OR rejected.

```typescript
// Classic use: add a timeout to an operation
const result = await Promise.race([
  fetchData(),
  new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Request timed out')), 5000)
  )
]);
```

**Use when:** you want a timeout, or you're trying multiple sources and want the fastest response (regardless of outcome).

### Promise.any — first SUCCESS wins

Returns the first Promise to **fulfil**. Ignores rejections unless ALL reject.

```typescript
// Try multiple servers; use whichever responds first successfully
const data = await Promise.any([
  fetchFromPrimary(),
  fetchFromSecondary(),
  fetchFromFallback(),
]);
```

**Use when:** you have redundant sources and want the fastest successful result.

### Summary table

| Method | Resolves with | Rejects if | Best for |
|---|---|---|---|
| `Promise.all` | Array of all values | Any single rejection | All-or-nothing parallel ops |
| `Promise.allSettled` | Array of `{status, value/reason}` | Never | Collect all outcomes |
| `Promise.race` | First settled value/error | First settled rejection | Timeouts |
| `Promise.any` | First fulfilled value | All reject | Fallback/redundancy |

---

## 8. async functions always return a Promise

This is one of the most misunderstood things about async/await.

```typescript
// This function is declared to return Promise<string>
async function greet(): Promise<string> {
  return 'hello';
  // JavaScript automatically wraps 'hello' in Promise.resolve('hello')
}

// Calling it WITHOUT await gives you a Promise, not a string:
const result1 = greet();       // result1 is Promise<string> — NOT 'hello'
const result2 = await greet(); // result2 is 'hello' ✓

// This is the #1 cause of "undefined" bugs with async code:
async function getCount(): Promise<number> {
  return 42;
}
console.log(getCount());        // prints: Promise { 42 }  ← NOT what you wanted
console.log(await getCount());  // prints: 42              ← correct
```

---

## 9. Common Mistakes

### Mistake 1: Floating Promise (forgot await)

```typescript
// BAD — the Promise is created and immediately discarded
// Playwright won't wait for it; the test races ahead
page.goto('/login');              // forgot await
page.getByTestId('btn').click();  // runs before goto finished!

// GOOD
await page.goto('/login');
await page.getByTestId('btn').click();
```

### Mistake 2: Sequential when parallel is possible

```typescript
// BAD — unnecessarily slow (step 2 waits for step 1 to finish)
const client1 = await connectClient('qa-1');
const client2 = await connectClient('qa-2');

// GOOD — both connect at the same time
const [client1, client2] = await Promise.all([
  connectClient('qa-1'),
  connectClient('qa-2'),
]);
```

### Mistake 3: Promise constructor anti-pattern

```typescript
// BAD — wrapping something that already returns a Promise
async function fetchData(): Promise<Data> {
  return new Promise((resolve) => {
    resolve(fetch('/api/data').then(r => r.json()));  // unnecessary wrapper
  });
}

// GOOD — just return the Promise directly
async function fetchData(): Promise<Data> {
  const response = await fetch('/api/data');
  return response.json();
}
```

### Mistake 4: Swallowing errors

```typescript
// BAD — error is caught and silently ignored; test passes when it shouldn't
try {
  await riskyOperation();
} catch (e) {}   // empty catch block hides bugs

// GOOD — always do something with the error
try {
  await riskyOperation();
} catch (e) {
  throw e;   // or log it, or fail the test explicitly
}
```

### Mistake 5: Subscribing AFTER triggering the event

```typescript
// BAD — you might miss the MQTT message if it arrives before subscribe
await sendCommand();        // triggers the message
await subscribe(topic);     // too late — message may have already passed

// GOOD — subscribe first, THEN trigger
await subscribe(topic);     // ready to receive
await sendCommand();        // now trigger
const msg = await waitForMessage(client, topic);
```

This is exactly the pattern used in `mqtt.spec.ts` and `device-command.spec.ts`.

---

## 10. Best Practices Checklist

```
✓  Always `await` or `.catch()` every Promise — never leave one floating
✓  Use async/await by default; .then() only for short transformation chains
✓  Use try/catch for error handling with async/await
✓  Type your Promises: Promise<User> not Promise<any> where possible
✓  Use unknown (not any) for caught errors in catch blocks
✓  Use Promise.allSettled when some failures are acceptable
✓  Use Promise.all when you need all results and can fail fast
✓  Subscribe to events BEFORE triggering the action that causes them
✓  Always clean up: client.end(), clearTimeout(), close connections
✓  Add timeouts to Promises that might never resolve

✗  Don't mix await and .then() in the same function
✗  Don't wrap already-Promise-returning functions in new Promise()
✗  Don't call async functions without await and expect the value
✗  Don't swallow errors with empty catch blocks: catch (e) {}
✗  Don't use any when a more specific type is available
✗  Don't create Promises you don't intend to await or .catch()
```

---

## 11. Playwright Patterns in This Project

### Pattern 1: Subscribe before trigger (mqtt.spec.ts, device-command.spec.ts)

```typescript
// Set up the message listener BEFORE clicking the button
const mqttClient = await connectClient('qa-test');
const messagePromise = waitForMqttMessage(mqttClient, 'commands/site-1/inv-101');

// NOW trigger the action
await device.getByTestId('command-btn-stop').click();

// NOW wait for the message that we may have already started receiving
const { payload } = await messagePromise;
```

### Pattern 2: Wrapping callback-based MQTT in a Promise (mqtt.spec.ts)

```typescript
function connectClient(clientId?: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const client = mqtt.connect('mqtt://localhost:1883', { clientId });
    client.on('connect', () => resolve(client));
    client.on('error', reject);
    setTimeout(() => reject(new Error('timeout')), 6000);
  });
}
```

### Pattern 3: Timeout safety net (mqtt.spec.ts, device-command.spec.ts)

```typescript
function waitForMessage(client: any, topic: string, ms = 10000): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`No message on '${topic}' within ${ms}ms`)),
      ms
    );
    client.subscribe(topic, () => {});
    client.on('message', (t: string, msg: Buffer) => {
      clearTimeout(timer);             // cancel timeout — message arrived
      resolve(JSON.parse(msg.toString()));
    });
  });
}
```

### Pattern 4: Parallel connections (mqtt.spec.ts)

```typescript
// Connect two clients at the same time, not one after the other
const [client1, client2] = await Promise.all([
  connectClient('qa-client-1'),
  connectClient('qa-client-2'),
]);
```

### Pattern 5: Playwright API request (mqtt.spec.ts, device-command.spec.ts)

Playwright's `request` fixture is Promise-based and works with async/await:

```typescript
test('command publishes MQTT message', async ({ request }) => {
  const loginRes = await request.post('http://localhost:3001/api/auth/login', {
    data: { username: 'admin', password: 'admin123' },
  });
  const { token } = await loginRes.json();

  await request.post('/api/sites/site-1/devices/inv-101/command', {
    headers: { Authorization: `Bearer ${token}` },
    data: { action: 'stop' },
  });
});
```

### Pattern 6: Running code in the browser (device-command.spec.ts)

`page.evaluate()` runs code inside the browser tab and returns a Promise:

```typescript
const status = await page.evaluate(async (url) => {
  const res = await fetch(url);      // this fetch() runs inside Chrome
  return res.status;
}, 'http://localhost:3001/api/sites');
```

---

*This cookbook covers the concepts you'll encounter in `mqtt.spec.ts`, `device-command.spec.ts`, `dashboard.spec.ts`, and `alerts.spec.ts`. Read the inline `CONCEPT[...]` comments in each spec file for where each pattern appears in context.*
