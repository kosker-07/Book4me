// S1-048: TXT lookups for own-domain verification. The resolver is replaceable so integration tests
// never reach the real DNS; production uses dns.promises.resolveTxt.
import { promises as dns } from "node:dns";

export type TxtResolver = (hostname: string) => Promise<string[][]>;

const defaultResolver: TxtResolver = hostname => dns.resolveTxt(hostname);
let resolver: TxtResolver = defaultResolver;

export const setTxtResolver = (fn: TxtResolver | null) => {
  resolver = fn ?? defaultResolver;
};

export const resolveTxt = (hostname: string) => resolver(hostname);
