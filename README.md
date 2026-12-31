<p align="center">
  <img src="web/logo.svg" alt="Encore logo: a black eye mask in a ring of stage lights" width="150">
</p>

<h1 align="center">Encore</h1>

<p align="center"><strong>Your record, without your name. Launch the next coin from a new wallet, and prove that a maker whose coin lived stands behind it.</strong></p>

<p align="center">
  <a href="https://github.com/sontrh/encore/actions/workflows/ci.yml"><img src="https://github.com/sontrh/encore/actions/workflows/ci.yml/badge.svg" alt="ci"></a>
</p>

<p align="center">
  <img src="docs/story.jpg" alt="How it works, in four pictures. 1: A coin on Four.meme has to live for a month. 2: Then its maker signs the book of living coins. 3: From a new wallet: one of these is mine. 4: On the date that was set, the mask falls." width="860">
</p>

Encore is for people who make coins on [Four.meme](https://four.meme). If a coin of yours lived, you enter it in a public book, with a key. Later you make a new coin from a new wallet, and a zero-knowledge proof says "one of these living coins is mine, and I never used it before". It does not say which one.

You can also set a date for your mask to fall. On that day everybody learns which coin was yours. Nobody has to be asked, and nobody can stop it, not even you.

Encore is a contract that works for every Four.meme coin there is, and a small [OpenFour](https://github.com/four-meme-community/openfour-docs) module for coins that cannot be made without such a proof.

**[Be a maker for a minute](https://sontrh.github.io/encore/#/try)**: pick one of a hundred real coins and make a new one from a wallet that nobody knows. Four.meme's own launcher on BNB Chain answers, and refuses you when you cheat. No wallet, no money, and nothing is sent: the page [asks a question](#asking-bnb-chain-about-the-day-after).

**[Watch the trials on BNB Chain](https://sontrh.github.io/encore/#/live)**: since 30 December 2026 the book has 419 real coins of Four.meme on trial, made by 310 wallets. The page shows what the contract has seen of each.

**[See a rehearsal](https://sontrh.github.io/encore/#/rehearsal)**: the real contracts run in your browser, no wallet needed. You guess who made a new coin, you may try to cheat, and after a minute and a half the masks fall.

**[Watch the film](https://youtu.be/z4-Fu2rYF14)** (2:25).

An entry for the [BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon), Four.meme track.

### Where to look

| Judged on | Weight | Where |
|---|---|---|
| Privacy and threat model | 30% | [Who can see what](#who-can-see-what), [the mask](#the-mask-and-the-day-it-falls), [the proof](#the-proof), [limits, and how it could be misused](#limits-and-how-it-could-be-misused) |
| Ecosystem fit | 25% | [The problem](#the-problem), counted on the whole chain; [Encore in Four.meme's launcher](#adding-it-to-openfour); [419 real coins on trial](https://sontrh.github.io/encore/#/live) |
| Innovation | 20% | [What is new](#what-is-new), next to the entries that come closest |
| Execution, tests and security reasoning | 15% | [Tests](#tests), [deployment](#deployment) |
| User experience | 10% | [Be a maker for a minute](https://sontrh.github.io/encore/#/try) and [the rehearsal](https://sontrh.github.io/encore/#/rehearsal), both without a wallet |

## Contents

- [The problem](#the-problem)
- [How it works](#how-it-works)
- [What counts as living](#what-counts-as-living)
- [Who can see what](#who-can-see-what)
- [The mask, and the day it falls](#the-mask-and-the-day-it-falls)
- [The proof](#the-proof)
- [Adding it to OpenFour](#adding-it-to-openfour)
- [Asking BNB Chain about the day after](#asking-bnb-chain-about-the-day-after)
- [Try it](#try-it)
- [Tests](#tests)
- [Limits, and how it could be misused](#limits-and-how-it-could-be-misused)
- [What is new](#what-is-new)
- [What comes next](#what-comes-next)
- [Deployment](#deployment)
- [Layout](#layout)
- [License](#license)

## The problem

On Four.meme your wallet is your name, and everybody can look it up. A maker whose coin did well has two choices for the next one:

- **Use the same wallet.** Bots watch it, and buy the new coin in its first second. Scammers and worse know who has money.
- **Use a new wallet.** Now the coin looks like all the others, and nearly all the others die.

How nearly? On 26 December 2026 we went through every PancakeSwap V2 pool on BNB Chain, all 4.1 million:

| | |
|---|---|
| Coins made on Four.meme's older launcher alone | 2,388,368 |
| Coins of both launchers that graduated to a pool<sup>1</sup> | 12,244 |
| of those, the ones that live by Encore's rule<sup>2</sup> | 404 |
| Wallets that made them | 299 |

So a record is rare, it is worth something to buyers, and today it cannot be shown without giving the wallet away. Those 299 wallets are who Encore is for, and they would be a crowd worth hiding in.

**For Four.meme** this means that the makers it most wants to keep can come back without being hunted, and that buyers have more to go by than a ticker.

<sub>1. Those with an address that ends in 4444 or ffff, as Four.meme's do, and with a pool in the money they were sold for. 2. With $5,000 as the least, by the pool's balance at that moment instead of a month's average. With $3,000 it is 490 coins of 370 wallets.</sub>

## How it works

```
anyone           --begin(coin)-------------------->  book      the trial: 30 days, by the pool's own running averages
maker's wallet   --enter(coin, public key)-------->  book      a line in the book. The secret half of the key is the record
anyone           --rollCall(page)----------------->  book      who on this page is alive today
a new wallet     --createToken(…, proof)---------->  OpenFour  "one of the living coins on this page is mine"
                                                       └─ Encore's module asks the book, and no proof means no coin
anyone           --unmask(secret, line)---------->  book      whose coin it was, once the date has come
```

1. **Your coin lives.** It graduates, and for 30 days there is real money in its pool and most of the coins stay in people's hands.
2. **You enter the book.** The wallet that made the coin puts in a public key. That wallet has nothing more to do, ever.
3. **The roll is called.** Once a day anybody can have the contract check who in the book is still alive. The living coins on a page of the book are the crowd you hide in: at least 16, at most 256.
4. **Encore.** A new wallet makes a new coin, and brings the proof. One living coin is good for one encore. If the new coin lives too, it becomes a record of its own.
5. **The mask falls**, if its maker chose a date. With the proof goes a seal that opens by itself, and from that day on the chain says whose coin it was.

**It works for every coin of Four.meme.** Coins of today's launcher can be entered and vouched for: `vouch` takes any address, before or after the coin is made. The module is for new kinds of coins that should not exist without a record.

Nobody runs it. The contract has no owner, no pause, no upgrade, and no money in it.

## What counts as living

Trading volume, holders and likes can be bought. Encore looks at two things that are costly to fake, both on the part of the pool whose shares Four.meme burned when the coin graduated:

- **There is money in it**: at least a floor that is set for each currency.
- **Most of the coins are not**: no more than half of the supply. When everybody has sold, the coins are back in the pool. This is the test that most fail: 11,758 of the graduates still have $1,000 in the pool, because the burned part can never leave. Only 492 of them have the coins in people's hands.

Both are averages over every second since the last look, worked out from the running price sums that PancakeSwap V2 pools keep. They are taken in the direction where bad times weigh more than good ones, so pumping the pool for ten days of thirty does not help.

**What a fake record costs.** You can buy your own coin out, hold everything for a month, and enter it. On a copy of BNB Testnet with Four.meme's and PancakeSwap's own contracts this left 22% of the money in the burned pool for good, and tied up the rest for a month and a day. It buys one encore.

## Who can see what

| | Sees | Cannot tell |
|---|---|---|
| Buyers, bots, anyone who reads the chain | who is in the book; that one of its living coins stands behind the new one | which one |
| The other makers in the book | the same | which one, except that it is not theirs |
| Everybody, after the date of a mask | which coin it was | |
| Four.meme | the same, and the internet address that asked for the new coin | which old coin it belongs to, unless you use the same connection for both |
| Whoever gets your record file | which coin is yours, and can use the record in your place | |

**How others check the rules.** Everything the contract goes by is on chain: the pool's averages, the key on each line, the roll call, and the proof with its seal, which the book keeps. Anybody can run the check again, and the page of each coin does it by itself. No server takes part.

## The mask, and the day it falls

What buyers fear about a new wallet is that there will be nobody to blame. So a maker can say when their mask falls: in 7 days, in 30, in a year, or never. Buyers see the choice, and what it is worth.

- **It is not a promise.** The number behind the record goes along with the proof, under a seal that only a certain number of [drand](https://drand.love) opens: a public clock run together by independent organisations, which gives out one number every three seconds. The number of that day does not exist yet.
- **You can check today that it will open**, and that the right secret is inside. The page of a coin does this in your browser, in about three seconds. The secret is torn in two a hundred times, each time in a new way. One half of every pair is on show, picked by a hash that nobody can steer. A seal that will not open gets through once in 2<sup>100</sup> tries.
- **Nobody can move the date, or swap the seal.** The proof is made for this date and this seal, and the contract refuses any other.
- **On the day** any browser opens it. Whoever likes writes the answer into the book, for 113,000 gas, and the contract checks the secret against the proof and the key on the line.

A maker may also take the mask off early. Nobody can put it back on.

Why would a maker choose this? Because the wallet is only in danger while the coin is young: bots, copycats and people who read trades. A month later a good coin is something to be known for. And a buyer who sees "this mask stays on" can ask why.

The seal is 22,432 bytes and brings `vouch` to 6 million gas, about 0.0003 BNB at mainnet's 0.05 gwei. A mask that stays on costs nothing extra.

## The proof

A one-out-of-many proof ([Groth and Kohlweiss 2015](https://eprint.iacr.org/2014/764)) with base-4 digits ([Bootle et al. 2015](https://eprint.iacr.org/2015/643)) and a linking tag in the way of [Triptych](https://eprint.iacr.org/2020/018). For the living keys `M_0 … M_n` it shows knowledge of `l` and `x` with `M_l = x·G` and `tag = x·H`, and says nothing about `l`. `H` belongs to this one book, so a key has one tag there, and a second use shows. The proof is bound to the address of the new coin and to its mask: copying it is no use.

There is no circuit and no trusted setup. The verifier is [one Solidity file](src/lib/OneOfMany.sol), whose equations are folded into a single multi-scalar multiplication:

| Hiding among | Proof | Gas for `vouch`, all in all |
|---|---|---|
| 16 coins | 1,152 bytes | 711,000 |
| 64 coins | 1,440 bytes | 1,184,000 |
| 256 coins | 1,728 bytes | 2,804,000, about 0.00014 BNB at mainnet's 0.05 gwei |

It is made in the browser, in about a second. A roll call costs 195,000 gas for 18 coins, and 2,166,000 for a full page.

**Why BLS12-381.** On 6 December 2026 the Ethereum Foundation [asked projects to treat BN254 as insecure](https://blog.ethereum.org/2026/12/06/bn254-security-warning) and to move away from it. No attack has been published. BN254 is the curve under most zero-knowledge apps on EVM chains. Encore does not use it. It uses the [EIP-2537](https://eips.ethereum.org/EIPS/eip-2537) precompiles that BNB Chain already has.

## Adding it to OpenFour

Encore is a custom-data module. It leaves token, curve, trade and migration to the preset, so it goes with any that migrates to PancakeSwap V2.

| | |
|---|---|
| Kind and tag | `customData` (5), `module.data.encore` |
| Implementation | [`EncoreModule.sol`](src/EncoreModule.sol), a beacon proxy like the others, with the book as an immutable |
| Create form | `page` (uint256), `time` (uint256), `proof` (bytes), as one tuple; or nothing, if the book has the proof already |
| `init` | asks the book. No valid proof, no coin: `NoRecord`, or the book's own reason |
| `afterHook` | nothing |
| `onMigrate` | starts the new coin's own trial, in a `try`: whatever the book says, it cannot keep a coin from graduating |
| Roles, fees, funds | none |

A coin's address follows from its creation arguments, so the maker knows it before they send, and the proof can be made for it. A mask with a date does not fit in OpenFour's form, so then the proof and the seal go ahead through `vouch`, and the form stays empty. The same goes for coins whose address is only known late, as with Four.meme's vanity endings.

**Risks for a reviewer.** `init` costs up to 2.8 million gas for a full page. The module calls one outside contract, the book, which is fixed at deployment. The book reads `tokens` of the Core, PancakeSwap's factory and pairs, and `totalSupply` of the coin; it writes only its own storage. A coin with an odd supply above 2^128 is refused. `EncoreBook` believes Four.meme's contracts about who made a coin: whoever can change those can make up a maker.

## Asking BNB Chain about the day after

The first trials on BNB Chain end on 29 January 2027, and before that there can be no encore. But a node can be asked what its contracts would say on the day after. **[Be a maker for a minute](https://sontrh.github.io/encore/#/try)** does that with one `eth_simulateV1` call, which six of the eight public nodes of BNB Chain that we tried answer:

1. A hundred makers enter their coins, on the day when the trials are over. A day later the roll is called.
2. Four.meme's team adds [`EncoreModule`](src/EncoreModule.sol) and a kind of coin that has it.
3. A new wallet makes a coin in Four.meme's launcher, with a proof that your browser has just made.

| What is real | What is played |
|---|---|
| The coins, their makers, and what is in their pools at that minute | The date, as if the pools stayed as they are |
| The book, Four.meme's launcher and PancakeSwap's pools, as they are on BNB Chain | The makers' part: none of them has entered yet, and we have nothing to do with them |
| The proof, and every yes and no | Four.meme's part: only its team can add a module |

With a hundred coins of a hundred wallets to hide among, the new coin takes 7.0 million gas, 0.00035 BNB at 0.05 gwei, the launcher's own work included. With a date for the mask it is 10.6 million, and the page checks the seal as any buyer could. Without a proof, with a proof caught from somebody else, or with a record that was used before, there is no coin. [`js/ahead.js`](js/ahead.js) puts the question together, and the page lets you copy it and ask a node yourself.

A hundred is what fits: nodes work on one question for 50 million gas, and a hundred makers who enter take 31 million.

Up or down, on every coin, is its price now against its average since the trial began, both from its own pool, and read again every 20 seconds. The logos are the coins' own, as Four.meme showed them on 31 December 2026. They come with the page in one picture, so opening it asks nobody but a node. Ten are missing: one is gone, and nine we did not want to show.

## Try it

- **[Be a maker for a minute](https://sontrh.github.io/encore/#/try)**: real coins, and answers from the contracts on BNB Chain, as told [above](#asking-bnb-chain-about-the-day-after). If you made a coin that is on trial, your wallet's address finds it.
- **[The rehearsal](https://sontrh.github.io/encore/#/rehearsal)**: you and twenty made-up makers. The page runs the contracts of `src/` in an EVM of its own. Four.meme and PancakeSwap are stand-ins there ([`StandIn.sol`](test/support/StandIn.sol)). You can try to cheat, and guess who made a coin. Then the masks fall, by a real number of drand's: that is the one thing the page gets from outside.
- **[The trials](https://sontrh.github.io/encore/#/live)**: real coins on trial, what their pools held on average since it began, and which of them would pass if it ended now. Nothing to sign, nothing to pay.
- **[For makers](https://sontrh.github.io/encore/#/makers)** on BNB Testnet: make a coin that lives, enter it, and come back from another wallet. This runs on a copy of OpenFour that Four.meme's own [developer kit](https://github.com/four-meme-community/openfour-docs) makes, because only they can add a module to theirs. The money is play money, the page mints it, and a month lasts ten minutes. You only need a little [test BNB](https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/) for gas. Twenty stand-in makers are in the book there. All of them are ours: they show how it works, and are no crowd to hide in.
- **[Check a coin](https://sontrh.github.io/encore/#/coin)**: who stands behind it, out of how many, and the proof once more.

To run it all on your own machine:

```sh
git clone --recursive https://github.com/sontrh/encore && cd encore
npm ci && forge build && npm run build   # the site is in dist/. The contracts take a few minutes
npm run e2e                              # needs a browser: npx playwright-core install chromium
```

## Tests

```sh
forge test --no-match-path "test/fork/*"   # the contracts
npm test                                   # the JavaScript
forge test --match-path "test/fork/*"      # against the real Four.meme, on copies of both networks
```

- **The contracts**, 73 tests: the trial, the roll, the proof, the mask and the module. Proofs come from the page's code and from a second prover written in Solidity. Some of the tests draw random numbers: honest proofs, proofs with one byte changed, and pools traded at random, whose averages are worked out a second way.
- **The JavaScript**, 19 tests: nodes that hang, prices, records, proofs, who gets into the crowd, and the seal of a mask, with one that will not open and one with the wrong secret inside.
- **On copies of BNB Testnet and BNB Chain**, 6 tests: the whole story on Four.meme's real OpenFour with PancakeSwap's real pools, the cost of a fake record, and real coins of both launchers, living and dead.
- **End to end**, with a real browser: `npm run e2e` plays the rehearsal, looks at the trials on BNB Chain, makes a coin among real ones there and tries five ways to cheat, and then plays the whole site on a copy of BNB Testnet, with the same scripts that deploy the real thing. In the rehearsal and on the copy it waits until a mask falls. The wallet in it treats the page as MetaMask does, and its owner says no half way, closes the page, and picks the wrong account.
- **Do the tests notice?** The contracts were broken on purpose in 75 ways, one at a time: a missing equation in the proof, a record used twice, an average taken the wrong way round. The tests caught every one.

## Limits, and how it could be misused

- **It has not been audited.** The book on BNB Chain never holds any money.
- **On BNB Chain there is no encore yet**, only on BNB Testnet, and as [a question](#asking-bnb-chain-about-the-day-after). The first trials end on 29 January 2027. Then at least 16 coins have to be entered by the wallets that made them, and nobody but their makers can do that.
- **It is a record, not a promise.** An encore says that somebody whose coin lived stands behind this one. The next coin may still die, or be a scam. The page of a coin says so, right under the stamp.
- **It never hides a bad record, but it cannot show one either.** Whoever has only dead coins cannot vouch. Whoever has a living one and ten dead ones can, and the dead ones do not show. A coin without an encore means nothing: everybody starts with none.
- **A record can be sold.** It is a secret number. A buyer gets one encore out of it, and has to trust the seller not to use it first.
- **A crowd is only as good as its members.** Somebody with five living coins is five lines of the page. The page of a coin tells how many wallets its crowd is made of.
- **Every mask that falls makes the crowd smaller** for those who keep theirs on: a coin that turned out to be behind one encore is not behind another. The page of a coin counts them.
- **The dates lean on drand.** If its organisations stopped for good, masks would stay on. If most of them conspired, they could take them off early.
- **The rest is up to you.** Paying for the new wallet from the old one, posting with the same account, or making the new coin a minute after you enter the book tells the whole story. The site says so where it matters.
- **Alive as of the roll call**, which may be two days old when the proof is made. After a long silence, one call judges all of that time at once.
- **Only the pools that Four.meme opens on PancakeSwap V2** count, in currencies that have a floor. Floors are set once: if BNB goes to ten times its price, a new book is due.

## What is new

**A mask with a date.** Zero-knowledge apps make people either known or unknown, for ever. Here somebody is unknown until a day that everybody can count on. We found no launchpad, and no reputation system, that does this.

**A record that nobody hands out.** Proofs about a group are old, and so is the wish to take a reputation along. [Semaphore](https://semaphore.pse.dev) proves membership, [Interep](https://github.com/interep-project/reputation-service) and [Sismo](https://github.com/sismo-core) turned accounts on other sites into such groups, and [UniRep](https://github.com/Unirep/Unirep) keeps points that a site gives you. In all of them somebody decides who is in: a server, a curator, or the site.

In Encore a coin's own pool decides, and goes on deciding every day. The record is one that took a month and real money to earn, it is used up by using it, and the next one has to be earned again.

[Topeng](https://github.com/irham3/topeng), another entry in this track, had the same wish at the same time: a maker shows from a new wallet that earlier launches of theirs sold out. It counts launches that were made with its own preset, in tiers, and a tier is lost if the next launch does not sell out. Encore works for the coins that exist already, asks whether they are still alive a month later, needs no circuit and no BN254, and lets the mask fall.

[Receipts](https://github.com/KingClaszzz/receipts), also in this track, hides a wallet's past on Four.meme as well, and names Encore as the closest idea. The two answer different people. Receipts is for traders: "I held", "I came early", and the first minutes of a launch for those who did. Encore is for makers: "a coin of mine lived". Three things follow from that:

| | Receipts | Encore |
|---|---|---|
| Who says that you belong | A list for each month, worked out off the chain from public trades. Anybody can work it out again | The contract, from the pool's own averages. There is no list |
| What a record costs to fake | By its own account little: a few small buys held for an hour earn a pass | A coin with real money in its pool for a month, and [22% of it gone for good](#what-counts-as-living) |
| Does it stay hidden | Always | Always, or until a date that nobody can move |

Receipts does without a line in a book, which Encore needs, so nobody has to enter anything and its crowds are there already. Its proofs rest on BN254, which Encore avoids.

**Prior work.** All of this was made for the hackathon, in December 2026. The proof in [`src/lib/`](src/lib) is shared with [Long Straw](https://github.com/sontrh/long-straw), our entry in the Flap track, a raffle whose winners stay secret, and the seal in [`js/seal.js`](js/seal.js) with [Embargo](https://github.com/sontrh/embargo), our entry in the NEAR track, trading records that open by themselves. The seal is verifiable encryption by cut and choose ([Camenisch and Damgård 1999](https://eprint.iacr.org/1999/008)) into [drand's time lock](https://eprint.iacr.org/2023/189), an idea that [Verifiable Timed Signatures](https://eprint.iacr.org/2020/1563) had for signatures. Everything that is not ours is listed under [License](#license).

## What comes next

1. **The makers.** When the first trials on BNB Chain end, on 29 January 2027, the page for makers has to work there as well, and the first sixteen coins have to come in.
2. **The module in a preset of Four.meme's**, once their team has reviewed it.
3. **A stamp on the coin's page**, for Four.meme and for the bots that rate new coins. It is one `view` call: `coins(token)`.

## Deployment

On BNB Chain, since 30 December 2026:

| | |
|---|---|
| The book. A trial takes 30 days, and the floors are 10 BNB, 5,000 USDT and 5,000 USD1 | [`0x222c…E585`](https://bscscan.com/address/0x222c78DF07aA1E7d660267F388fd5aC37C2Fe585) |
| It reads Four.meme's own contracts, both launchers | [`0xebe7…27f3`](https://bscscan.com/address/0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3) and [`0x5c95…762b`](https://bscscan.com/address/0x5c952063c7fc8610FFDB798152D69F0B9550762b) |
| Deployed | [`0x8209…3197`](https://bscscan.com/tx/0x82090b06164f717b61605b152529bc08e9886683158f9cb06ca95c6ac07e3197), 3,673,903 gas |
| 419 trials begun, in eleven transactions | [the first](https://bscscan.com/tx/0xeb1c4338731548076d49b7beccaf18eda6386103470f8480c56235c62b0afd4f), [the last](https://bscscan.com/tx/0x105459265d37d0bd6584ed24ccde21b6558758b22f2370db6ccac17ac17f1369) |

All of it cost 0.004 BNB, less than two dollars. Nobody had to allow it: the book reads coins that exist already, and anybody can start a trial. These are the coins of our [survey](#the-problem) whose pools were still above the floors that day. There are a few more than in the table up there, because 10 BNB were worth less than $5,000. We have nothing to do with their makers, and none of them has entered the book. A few minutes after the last trial began, 401 of the 419 would have passed. [`bot/mainnet.mjs`](bot/mainnet.mjs) did it, and starts more trials for whoever runs it.

On BNB Testnet, where everything can be tried:

| | BNB Testnet |
|---|---|
| The book | [`0xede6…ae23`](https://testnet.bscscan.com/address/0xede6aa860e620b38ac9d812a9c522f486dcaae23) |
| The module | [`0x3d4f…d6e9`](https://testnet.bscscan.com/address/0x3d4f175304afca1176ee73ebb06c854c3cf5d6e9) |
| Our copy of OpenFour, its core | [`0xe607…56Dc`](https://testnet.bscscan.com/address/0xe60716aC2538ACFbF7108F118aADC7E32AE056Dc) |
| and its registry, with Encore as preset `1778027695722` | [`0x9009…0c85`](https://testnet.bscscan.com/address/0x90091F69f1A5830E408521A5A5A4F434bBe50c85) |
| Play money | [`0xa2d2…b3cb`](https://testnet.bscscan.com/address/0xa2d2a7cdaa33c5fbc108072db323d6062d7fb3cb) |

On the book there a month and a day last ten minutes each. The first twenty lines are ours: CAST01 to CAST20 were made, sold out, tried and entered by [`bot/cast.mjs`](bot/cast.mjs) on 27 December 2026, so that the first visitor has a crowd to stand in. All of them are ours, so nobody is hidden by them.

The first encore there, made on the same day through the site, in a real browser:

| | |
|---|---|
| The old coin, SEEN, lived and went into the book on line 21 | [`0x2ee3…f9bf`](https://testnet.bscscan.com/tx/0x2ee3c82af7c7a656268cfe631eb91d49f7faa1cd1aa0624fd7e1c3d670c1f9bf) |
| A new wallet sent the book a proof, as one of 21 living coins, and the seal of a mask | [`0x2d25…6f57`](https://testnet.bscscan.com/tx/0x2d252ff11797c1fef0e22074c7f3dca188ea0ca1812190c445d855308efa6f57), 5,995,335 gas |
| and made the new coin, [WHO](https://testnet.bscscan.com/address/0xFcc274Ea1E2c1bFa3003c19402b5CBFC1fF93626) | [`0x0774…e203`](https://testnet.bscscan.com/tx/0x07740dfcc86494cae512e32d8fefb2bceecee8b622864318db8a74f9f36ae203) |
| Four minutes later the mask fell by itself, and somebody wrote down whose coin it was | [`0x14e1…f1a4`](https://testnet.bscscan.com/tx/0x14e1261c8eaa1a17cb3a365fdcaa4e2c1ce81400013a8a2dfecce9e90d1df1a4), 113,053 gas |

## Layout

| | |
|---|---|
| `src/EncoreBook.sol` | the book: trials, lines, roll calls, and who has an encore |
| `src/EncoreModule.sol` | the OpenFour module |
| `src/lib/` | the proof, the curve's precompiles, and storage for long papers |
| `src/openfour/` | OpenFour's interfaces, unchanged |
| `js/` | the prover, records, masks (`mask.js`, `seal.js`, `drand.js`), chain access, and the question to BNB Chain (`ahead.js`), used by the site, the bots and the tests |
| `bot/` | `mainnet.mjs` puts the book on BNB Chain and starts trials, `deploy.mjs` deploys to the test network, `roll.mjs` calls the roll, `cast.mjs` fills the test network's book |
| `web/` | the site: no framework, no server, no tracking |

## License

[MIT](LICENSE). The files in `src/openfour/` are from Four.meme's [openfour-docs](https://github.com/four-meme-community/openfour-docs) (MIT, unchanged). [OpenZeppelin Contracts](https://github.com/OpenZeppelin/openzeppelin-contracts), [viem](https://viem.sh), [noble](https://paulmillr.com/noble/) and [forge-std](https://github.com/foundry-rs/forge-std) are MIT, and the EVM in the page is [EthereumJS](https://github.com/ethereumjs/ethereumjs-monorepo) (MPL-2.0). The fonts in `web/fonts/` are under the [SIL Open Font License](web/fonts/OFL.txt). The logos in `web/coins.webp` belong to the makers of the coins.
