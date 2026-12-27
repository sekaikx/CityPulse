export type Point = [number, number];
export type BaseSource = "USGS" | "EMSC" | "EONET" | "GDACS" | "IODA";
export type Publisher = "BBC World" | "The Guardian" | "UN News";
export type Source = BaseSource | Publisher | "PortWatch" | "Yahoo Finance";
export type Kind =
  | "News"
  | "Conflict"
  | "Trade"
  | "Markets"
  | "Earthquake"
  | "Fire"
  | "Storm"
  | "Flood"
  | "Volcano"
  | "Internet"
  | "Other";
export type Signal = {
  id: string;
  source: Source;
  kind: Kind;
  title: string;
  location: string;
  country?: string;
  countries?: string[];
  time: number;
  detail: string;
  url: string;
  metric: string;
  point?: Point;
  snapshot?: boolean;
  history?: { label: string; value: number }[];
  change?: number | null;
  topic?: string;
  magnitude?: number;
  started?: number;
  links?: { source: Source; url: string }[];
  track?: Point[];
};
