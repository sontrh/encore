// Making coins on OpenFour, the way its integration guide describes it.
import { concatHex, encodeAbiParameters, encodePacked, getContractAddress, keccak256, parseAbi, parseEther, toBytes } from "viem";
import { privateKeyToAccount } from "viem/accounts";

/** On Four.meme, its server signs each new coin. On our test copy of OpenFour this key does, and anybody can use it. */
export const TEST_SIGNER = keccak256(toBytes("The key that signs new coins on Encore's test copy of OpenFour. It is public on purpose."));

const CONFIG = "(uint32 version, address creator, uint256 presetId, address token, string name, string symbol, uint256 maxSupply, uint256 saleAmount, uint256 raiseAmount, address quoteAsset, address vault, address curveModule, address tradeModule, address migrateModule, address tokenModule, address customData, uint256 createBlock, bool exists, bool paused, bool antiSniperEnabled)";
const METADATA = "(bytes32 moduleId, string version, string name, string description, address author, uint16 feeShareBps)";
const PRESET = "(uint256 id, string name, string description, string version, bool active, bool createEnabled, address validator, bytes32 tokenModuleId, bytes32 vaultModuleId, bytes32 curveModuleId, bytes32 tradeModuleId, bytes32 migrateModuleId, bytes32 tokenImplId, bytes32 customDataId, address author)";

export const coreAbi = parseAbi([
  "function createToken(bytes args, bytes signature) payable returns (address token)",
  "function buyByBudget(address token, uint256 maxPay, uint256 minOut, uint256 options, bytes proof) payable",
  `function tokens(address token) view returns (${CONFIG.slice(1, -1)})`,
  "function registry() view returns (address)",
  "function owner() view returns (address)",
  "function signer() view returns (address)",
  "function setSigner(address signer)",
  "error CoreErrRequestExpired()", "error CoreErrRequestAlreadyUsed()", "error CoreErrDuplicateToken()", "error CoreErrSlippage()",
  "error NoRecord()", "error BadProof()", "error RecordUsed()", "error OldRollCall()", "error CrowdTooSmall()",
]);

export const registryAbi = parseAbi([
  "function openFourCore() view returns (address)",
  "function createDeployer() view returns (address)",
  "function owner() view returns (address)",
  "function getPresetTokenImpl(uint256 presetId) view returns (address)",
  `function getPreset(uint256 presetId) view returns (${PRESET})`,
  `function upsertPreset(${PRESET} preset)`,
  `function upsertModule(bytes32 key, address implementation, uint8 kind, ${METADATA} metadata, bool active)`,
]);

export const moduleAbi = parseAbi(["function getInitParams() view returns (bytes)", "function book() view returns (address)"]);

const ARGS = [{
  type: "tuple", components: [
    { type: "uint256", name: "requestId" }, { type: "uint256", name: "presetId" }, { type: "uint256", name: "validTimestamp" },
    { type: "uint256", name: "createFee" }, { type: "uint256", name: "presaleQuote" }, { type: "bool", name: "antiSniperEnabled" },
    { type: "address", name: "partner" },
    { type: "tuple", name: "initParams", components: [
      { type: "string", name: "name" }, { type: "string", name: "symbol" }, { type: "string", name: "tokenUri" },
      { type: "uint256", name: "maxSupply" }, { type: "uint256", name: "saleAmount" }, { type: "uint256", name: "raiseAmount" },
      { type: "address", name: "quoteAsset" }, { type: "bytes32", name: "tokenSalt" }, { type: "bytes", name: "tokenParams" },
      { type: "bytes", name: "vaultParams" }, { type: "bytes", name: "curveParams" }, { type: "bytes", name: "tradeParams" },
      { type: "bytes", name: "migrateParams" }, { type: "bytes", name: "customDataParams" },
    ] },
  ],
}];
const ZERO = "0x0000000000000000000000000000000000000000";

/** Where a coin keeps its custom-data module, in what `tokens` gives back. */
export const customDataOf = (config) => config[15];

/** What the Encore module takes when a coin is made: one tuple, as OpenFour wants it. */
export const encodeParams = ({ page, time, proof }) => encodeAbiParameters(
  [{ type: "tuple", components: [{ type: "uint256", name: "page" }, { type: "uint256", name: "time" }, { type: "bytes", name: "proof" }] }],
  [{ page: BigInt(page), time: BigInt(time), proof }]);

/** The arguments for createToken, and the signature that goes with them. */
export async function signCreation({ chainId, signerKey = TEST_SIGNER, maker, presetId, requestId, until, name, symbol, raise, money, params = "0x",
  supply = parseEther("10000000000"), sale = parseEther("8000000000") }) {
  const args = encodeAbiParameters(ARGS, [{
    requestId, presetId, validTimestamp: BigInt(until), createFee: 0n, presaleQuote: 0n, antiSniperEnabled: false, partner: ZERO,
    initParams: {
      name, symbol, tokenUri: "", maxSupply: supply, saleAmount: sale, raiseAmount: raise,
      quoteAsset: money, tokenSalt: `0x${"00".repeat(32)}`, tokenParams: "0x", vaultParams: "0x", curveParams: "0x", tradeParams: "0x",
      migrateParams: "0x", customDataParams: params,
    },
  }]);
  const digest = keccak256(encodePacked(["string", "uint256", "address", "bytes32"], ["createOpenFourToken", BigInt(chainId), maker, keccak256(args)]));
  return [args, await privateKeyToAccount(signerKey).signMessage({ message: { raw: digest } })];
}

/** Where a coin will be. The proof is bound to it, so it has to be known before the coin is made. */
export const addressOfCoin = ({ requestId, presetId, maker, implementation, deployer }) => getContractAddress({
  opcode: "CREATE2", from: deployer,
  salt: keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }, { type: "address" }], [requestId, presetId, maker])),
  bytecode: concatHex(["0x3d602d80600a3d3981f3363d3d373d3d3d363d73", implementation, "0x5af43d82803e903d91602b57fd5bf3"]),
});
