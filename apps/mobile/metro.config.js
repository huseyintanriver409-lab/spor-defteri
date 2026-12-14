const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, "../..");

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(projectRoot);

// Watch the entire monorepo so @spor-defteri/core and @spor-defteri/sync are resolved directly.
config.watchFolders = [monorepoRoot];

// Resolve packages from both the mobile app and the monorepo root node_modules.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(monorepoRoot, "node_modules"),
];

// Enable package.json "exports" resolution for workspace packages (@spor-defteri/core, @spor-defteri/sync).
config.resolver.unstable_enablePackageExports = true;

module.exports = config;
