function createServices(deps) {
  const services = {};
  for (const name of [
    "displayControl",
    "accounts",
    "imports",
    "training",
    "reception",
    "scoring",
    "promotion",
    "analytics",
    "exceptions",
    "queries",
    "mqttSettings"
  ]) {
    const factory =
      name === "queries"
        ? "createQueryService"
        : "create" + name[0].toUpperCase() + name.slice(1) + "Service";
    services[name] = require("./" + name)[factory]({ ...deps, services });
  }
  return services;
}
module.exports = { createServices };
