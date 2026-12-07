/**
 * Ambient types for the "bun:test" module.
 *
 * The project's own typecheck (tsconfig.json, "types": ["vite/client"]) does not
 * load bun's bundled declarations, so the three WhatsApp test files that import
 * from "bun:test" failed with TS2307. This file gives tsc just enough shape to
 * check those imports; it changes nothing at runtime (the tests still run with
 * `bun test`, which provides the real implementation).
 */
declare module "bun:test" {
  type TestFn = (
    name: string,
    fn?: () => void | Promise<void>,
    timeout?: number,
  ) => void;

  interface Matchers {
    toBe(expected: unknown): void;
    toEqual(expected: unknown): void;
    toContain(expected: unknown): void;
    toHaveLength(expected: number): void;
    toMatch(expected: string | RegExp): void;
    toBeTruthy(): void;
    toBeFalsy(): void;
    toBeNull(): void;
    toBeUndefined(): void;
    toBeDefined(): void;
    toBeGreaterThan(expected: number): void;
    toBeLessThan(expected: number): void;
    toThrow(expected?: unknown): void;
    readonly not: Matchers;
    readonly resolves: Matchers;
    readonly rejects: Matchers;
    [key: string]: any;
  }

  function expect(actual: unknown): Matchers;

  const test: TestFn;
  const it: TestFn;
  const describe: TestFn;
  const beforeAll: (fn: () => void | Promise<void>) => void;
  const beforeEach: (fn: () => void | Promise<void>) => void;
  const afterAll: (fn: () => void | Promise<void>) => void;
  const afterEach: (fn: () => void | Promise<void>) => void;

  export {
    test,
    it,
    describe,
    expect,
    beforeAll,
    beforeEach,
    afterAll,
    afterEach,
  };
}
