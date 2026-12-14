// Minimal Fetch API surface so @spor-defteri/sync typechecks without DOM types
// (compatible with browsers, React Native, Node 18+, and Cloudflare Workers).
interface RequestInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

interface Response {
  readonly ok: boolean;
  readonly status: number;
  text(): Promise<string>;
  json(): Promise<any>;
}

declare function fetch(input: string, init?: RequestInit): Promise<Response>;

declare class URLSearchParams {
  constructor(init?: Record<string, string> | string);
  toString(): string;
}
