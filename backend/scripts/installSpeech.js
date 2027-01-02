// Installs the speech program (TinyASR, about 150 MB) in backend/.speech. Needs Python 3.12 or newer.
// Every package is pinned by its hash in services/speech/requirements.txt.
const { spawnSync } = require("node:child_process");
const { existsSync, rmSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const { FOLDER, INSTALLED, READY } = require("../services/speech");

const run = (command, args) => {
  const { status } = spawnSync(command, args, { stdio: "inherit" });
  if (status !== 0) {
    console.error(`Failed: ${command} ${args.join(" ")}`);
    process.exit(1);
  }
};

rmSync(READY, { force: true });
if (!existsSync(INSTALLED)) {
  const check = "import sys; sys.exit(sys.version_info < (3, 12))";
  const python = ["python3", "python"].find((each) => spawnSync(each, ["-c", check]).status === 0);
  if (!python) {
    console.error("Python 3.12 or newer is needed (on Ubuntu: sudo apt-get install -y python3-venv)");
    process.exit(1);
  }
  run(python, ["-m", "venv", FOLDER]);
}
const requirements = path.join(__dirname, "..", "services", "speech", "requirements.txt");
run(INSTALLED, ["-m", "pip", "install", "--disable-pip-version-check", "--require-hashes", "--only-binary", ":all:", "-r", requirements]);
run(INSTALLED, ["-c", "from tinyasr_indic import STT; STT('hi'); STT('en')"]);
writeFileSync(READY, "");
console.log("The speech program is ready");
