export type Point = [number, number];
export type Source = "USGS" | "EMSC" | "EONET" | "GDACS" | "IODA";
export type Kind =
  "Earthquake" | "Fire" | "Storm" | "Flood" | "Volcano" | "Internet" | "Other";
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
  magnitude?: number;
  started?: number;
  links?: { source: Source; url: string }[];
  track?: Point[];
};
