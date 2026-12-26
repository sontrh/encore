// The rehearsal: the contracts of src/, the very same bytecode, run by an EVM inside the page. Only Four.meme and
// PancakeSwap are a stand-in (test/support/StandIn.sol), because the real ones live on a chain.
import { Common, Hardfork, Mainnet } from "@ethereumjs/common";
import { createEVM } from "@ethereumjs/evm";
import { createAccount, createAddressFromString, createBlock, hexToBytes } from "./ethereumjs.js";
import { bytesToHex, decodeErrorResult, decodeFunctionResult, encodeAbiParameters, encodeFunctionData, parseAbi, parseEther } from "viem";
import { bookAbi } from "../js/chain.js";

export const CHAIN = 97, DAY = 86_400, TRIAL = 30 * DAY;
export const RAISE = parseEther("20000"), FLOOR = parseEther("5000");
const DOLLAR = "0x" + "d0".repeat(20), ZERO = "0x" + "00".repeat(20);

const standInAbi = parseAbi([
  "function create(address module, bytes params, uint256 requestId, uint256 raise, address money) returns (address token)",
  "function addressOf(uint256 requestId, address maker) view returns (address)",
  "function graduate(address token) returns (address pool)",
  "function tradeTo(address money, uint256 amount)",
]);
const abi = [...standInAbi, ...bookAbi];

export class Theatre {
  /** @param code  the creation code of the book, the module and the stand-in, as hex */
  static async open(code, time) {
    const theatre = new Theatre();
    const common = new Common({ chain: { ...Mainnet, chainId: CHAIN }, hardfork: Hardfork.Prague });
    theatre.evm = await createEVM({ common });
    theatre.time = time;
    theatre.pools = new Map();
    const deploy = async (data) => (await theatre.run({ data })).created;
    theatre.four = await deploy(code.standIn);
    theatre.book = await deploy(code.book + encodeAbiParameters(
      ["address", "address", "address", "uint256", "uint256", "address[]", "uint256[]"].map((type) => ({ type })),
      [theatre.four, ZERO, theatre.four, BigInt(TRIAL), BigInt(DAY), [DOLLAR], [FLOOR]],
    ).slice(2));
    theatre.module = await deploy(code.module + encodeAbiParameters([{ type: "address" }], [theatre.book]).slice(2));
    return theatre;
  }

  async run({ from = "0x" + "e0".repeat(20), to, data }) {
    const caller = createAddressFromString(from);
    if (!await this.evm.stateManager.getAccount(caller)) await this.evm.stateManager.putAccount(caller, createAccount({ balance: 0n, nonce: 0n }));
    const result = await this.evm.runCall({
      caller, to: to && createAddressFromString(to), data: hexToBytes(data), gasLimit: 40_000_000n, block: createBlock(this.time),
    });
    const { exceptionError, returnValue, executionGasUsed } = result.execResult;
    if (exceptionError) throw Object.assign(new Error(exceptionError.error), { data: bytesToHex(returnValue) });
    return { data: bytesToHex(returnValue), gas: Number(executionGasUsed), created: result.createdAddress?.toString() };
  }

  /** Call a contract. A refusal throws an error whose message is the contract's own word for it. */
  async call(to, functionName, args = [], from) {
    try {
      const { data, gas } = await this.run({ from, to, data: encodeFunctionData({ abi, functionName, args }) });
      return { result: decodeFunctionResult({ abi, functionName, data }), gas };
    } catch (error) {
      if (!error.data || error.data === "0x") throw error;
      throw new Error(decodeErrorResult({ abi, data: error.data }).errorName);
    }
  }

  read = async (functionName, ...args) => (await this.call(this.book, functionName, args)).result;
  addressOf = async (requestId, maker) => (await this.call(this.four, "addressOf", [requestId, maker])).result;

  /** Make a coin. With `params` it is one of the preset that has our module, and they are what the module gets. */
  create = async (maker, requestId, params) =>
    this.call(this.four, "create", [params ? this.module : ZERO, params ?? "0x", requestId, RAISE, DOLLAR], maker);

  async graduate(token) {
    this.pools.set(token, (await this.call(this.four, "graduate", [token])).result);
  }

  trade = (token, money) => this.call(this.pools.get(token), "tradeTo", [DOLLAR, money]);
  write = (functionName, args, from) => this.call(this.book, functionName, args, from);
}
