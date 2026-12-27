const area = new URLSearchParams(location.search).get("area");
if (
  ["london", "central", "helsinki"].includes(area || "") ||
  location.hash.startsWith("#trip=")
)
  import("./main");
else import("./world/World");
