export type NewsItem = {
  id: string;
  title: string;
  url: string;
  source: string;
  time: number;
  conflict: boolean;
  trade: boolean;
};
export type Market = {
  symbol: string;
  name: string;
  group: string;
  price: number;
  change: number | null;
  currency: string;
  time: number;
  url: string;
  history: number[];
};
export type Passage = {
  id: string;
  name: string;
  date: string;
  ships: number;
  baseline: number | null;
  change: number | null;
  history: { date: string; ships: number }[];
};
export type FeedResult<T> = {
  data: T;
  checked: number;
  stale: boolean;
  error?: string;
};
export type NewsSource = { source: string; items: NewsItem[] };
