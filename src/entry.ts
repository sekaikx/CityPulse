const params = new URLSearchParams(location.search);
const area = params.get("area");
if (
  ["london", "central", "helsinki"].includes(area || "") ||
  location.hash.startsWith("#trip=")
)
  import("./main");
else import("./world/World");
