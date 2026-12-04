const fs = require("fs");
const jszip = require("jszip");
const crypto = require("crypto");
const path = require("path");
const MakerZIP = require("@electron-forge/maker-zip").default;

const date = new Date().toISOString();

class MakerJSZip extends MakerZIP {
  async make({ dir, makeDir, appName, packageJSON, targetArch, targetPlatform }) {
    const zipDir = ["darwin", "mas"].includes(targetPlatform) ? path.resolve(dir, `${appName}.app`) : dir;
    const zipName = `${path.basename(dir)}-${packageJSON.version}.zip`;
    const zipPath = path.resolve(makeDir, "zip", targetPlatform, targetArch, zipName);
    await this.ensureFile(zipPath);

    const zip = new jszip();
    const addDirectory = async (directory, archiveDirectory = "") => {
      const entries = await fs.promises.readdir(directory, { withFileTypes: true });
      if (!entries.length && archiveDirectory) {
        zip.folder(archiveDirectory);
      }
      for (const entry of entries) {
        const sourcePath = path.join(directory, entry.name);
        const archivePath = path.posix.join(archiveDirectory, entry.name);
        if (entry.isDirectory()) {
          zip.folder(archivePath);
          await addDirectory(sourcePath, archivePath);
        } else if (entry.isSymbolicLink()) {
          zip.file(archivePath, await fs.promises.readlink(sourcePath), { unixPermissions: 0o120777 });
        } else if (entry.isFile()) {
          const stats = await fs.promises.stat(sourcePath);
          zip.file(archivePath, await fs.promises.readFile(sourcePath), { unixPermissions: stats.mode & 0o777 });
        }
      }
    };

    await addDirectory(zipDir);
    const options = { type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 9 }, platform: "UNIX" };
    await fs.promises.writeFile(zipPath, await zip.generateAsync(options));
    return [zipPath];
  }
}

const generateBuildFile = (platform, arch, maker) => {
  const package = fs.readFileSync(path.join(__dirname, "package.json"), "utf8");
  const hash = crypto.createHash("sha256").update(package);
  const data = {
    id: hash.digest("hex").slice(-6),
    platform: platform,
    arch: arch,
    maker: maker,
    date: date,
  };
  return JSON.stringify(data, null, 2);
};

module.exports = {
  packagerConfig: {
    ignore: [
      /^\/out(?:\/|$)/,
      /^\/\.git(?:\/|$)/,
      /^\/\.github(?:\/|$)/,
      /^\/\.idea(?:\/|$)/,
      /^\/\.gitignore$/,
      /^\/install\.sh$/,
      /^\/forge\.config\.js$/,
      /^\/yarn\.lock$/,
    ],
  },
  makers: [
    {
      name: "@electron-forge/maker-deb",
      config: {
        options: {
          productName: "TouchKio",
          productDescription: "Kiosk mode application for a Home Assistant dashboard",
          categories: ["Network"],
          icon: "img/icon.png",
        },
      },
    },
    new MakerJSZip(),
  ],
  publishers: [
    {
      name: "@electron-forge/publisher-github",
      config: {
        repository: {
          owner: "jace230",
          name: "touchkio",
        },
        draft: true,
      },
    },
  ],
  hooks: {
    postPackage: async (config, results) => {
      for (const outputPath of results.outputPaths) {
        const [name, platform, arch] = path.basename(outputPath).split("-");
        const buildFile = path.join(outputPath, "resources", "app", "build.json");
        fs.writeFileSync(buildFile, generateBuildFile(platform, arch, "deb"), { encoding: "utf8" });
      }
    },
    postMake: async (config, results) => {
      for (const result of results) {
        const artifacts = [];
        for (const artifact of result.artifacts) {
          if (artifact.includes(".zip")) {
            const [name, platform, arch] = path.basename(artifact).split("-");
            const buildFile = path.join(`${name}-${platform}-${arch}`, "resources", "app", "build.json");
            const options = { type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 9 } };
            const zip = await jszip.loadAsync(fs.readFileSync(artifact));
            zip.file(buildFile, generateBuildFile(platform, arch, "zip"));
            fs.writeFileSync(artifact, await zip.generateAsync(options));
          }
          if (artifact.includes("amd64")) {
            const renamed = artifact.replace("amd64", "x64");
            fs.renameSync(artifact, renamed);
            artifacts.push(renamed);
          } else {
            artifacts.push(artifact);
          }
        }
        result.artifacts = artifacts;
      }
    },
  },
};
