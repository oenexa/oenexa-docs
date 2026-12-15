# Mathematical Foundations of Blockchains & Post-Quantum Cryptography (Deep Guide)

> **Learning Objectives**
> Rather than treating blockchain primitives as mysterious black boxes, this guide unpacks **every single mathematical mechanism** step by step with concrete numbers:
> - **Polynomial Rings ($R_q$)**, **Lattice Algebra (`M-LWE` / `M-SIS`)**, **Rejection Sampling**, and **NTT `~77 µs` Acceleration** behind `ML-DSA-65` and `ML-KEM-768`.
> - **Quantum Threat Physics:** Exact reason **Shor's QFT** breaks classical ECDSA/RSA while **Grover's $\sqrt{N}$** cannot break `SHA-3-256` or lattices.
> - **Keccak-`f[1600]` Sponge Non-Linearity ($\chi$)**, **$\text{GF}(2^{128})$ GHASH Integrity**, and **`Argon2id` Memory-Hardness**.
> - **Blockchain Economics & Consensus Proofs:** Geometric supply cap convergence, EIP-1559 differential fee stability, BFT quorum overlap ($|S_1 \cap S_2| \ge 2Q - N$), AMM hyperbolic slippage, and Sparse Merkle `2^256` addressing.

---

## 1. Modular Arithmetic & Polynomial Quotient Rings ($R_q$)

Every post-quantum signature (`ML-DSA-65`) and key-encapsulation (`ML-KEM-768`) inside `oenexa-node` operates over a **Polynomial Quotient Ring**:

$$R_q = \mathbb{Z}_q[X] / (X^{256} + 1)$$

> **Mathematical Meaning Explained Step by Step**
> 1. **$\mathbb{Z}_q$ ("Integers mod $q$"):** Numbers wrap around like a clock with $q$ ticks. For `ML-DSA-65`, $q = 8,380,417$. Additions and multiplications never overflow to infinity — every value stays cleanly bounded in $[0, q-1]$.
> 2. **$[X]$ ("Polynomial with 256 integer slots"):** Instead of encrypting 1 giant 4,096-bit RSA integer, we pack **256 small integers** inside one polynomial $f(X) = a_0 + a_1 X + a_2 X^2 + \dots + a_{255} X^{255}$.
> 3. **$/ (X^{256} + 1)$ ("Negacyclic Wrap Rule"):** Whenever multiplication reaches $X^{256}$, replace **$X^{256} \equiv -1$**! Just like $7 + 7 \equiv 2 \pmod{12}$ on a clock, high powers fold cleanly back into length `256`.

### Concrete Toy Multiplication Example ($\text{deg} = 4, \; q = 23$)
Compute $(3 + 5 X^2) \cdot (4 + 2 X^2) \pmod{X^4 + 1, \; 23}$:
1. **Expand normally:** $12 + (6 + 20) X^2 + 10 X^4$.
2. **Apply $X^4 \equiv -1$:** Substitute $X^4 = -1 \implies 12 + 26 X^2 - 10 = 2 + 26 X^2$.
3. **Reduce modulo $23$:** $26 \bmod 23 = 3 \implies \mathbf{2 + 3 X^2}$.

Every product always remains a fixed-size 4-element (in production, `256`-element) array!

---

## 2. How Post-Quantum Signatures (`ML-DSA-65`) Work Mathematically

Classical Bitcoin/Ethereum (`secp256k1` ECDSA) hides a scalar $x$ via $P = x \cdot G$. A quantum computer breaks that periodicity instantly. **`ML-DSA-65`** rests on two lattice problems nobody knows how to solve cleanly even on quantum hardware:

1. **M-LWE (Module Learning With Errors):** Given random matrix $\mathbf{A} \in R_q^{6 \times 5}$ and public vector $\mathbf{t} = \mathbf{A}\mathbf{s}_1 + \mathbf{s}_2 \pmod q$, solving for tiny secrets $(\mathbf{s}_1, \mathbf{s}_2)$ fails because noise vector $\mathbf{s}_2$ breaks Gaussian elimination!
2. **M-SIS (Module Short Integer Solution):** Forging a signature without knowing $(\mathbf{s}_1, \mathbf{s}_2)$ requires synthesizing a brand-new short vector $\mathbf{z}$ satisfying $\mathbf{A}\mathbf{z} - c\mathbf{t} \approx \mathbf{w}$ — equivalent to finding an impossibly short point inside a dense 1,280+ dimensional lattice!

```mermaid
flowchart LR
    K["1. KeyGen\nt = A·s1 + s2 mod q"] --> C["2. Commit Mask\nw = A·y mod q"]
    C --> R["3. Challenge Hash\nc = H(w1 || msg)"]
    R --> Z{"4. Response & Abort Check\nz = y + c·s1\nSafe Bounds?"}
    Z -->|"Abort! Retry fresh y"| C
    Z -->|"Pass (0 leakage)"| V["5. Verifier Algebra\nA·z - c·t == w - c·s2"]
```

### Complete Step-by-Step Algebraic Proof (Verifier Without Knowing Secrets!)
Why does verification check out when a verifier **never sees $\mathbf{s}_1$, $\mathbf{s}_2$, or mask $\mathbf{y}$**? Follow the exact substitution step by step:
1. **Signer builds Public Key:** $\mathbf{t} = \mathbf{A}\mathbf{s}_1 + \mathbf{s}_2 \pmod q$.
2. **Signer masks secret with random $\mathbf{y}$:** Commits $\mathbf{w} = \mathbf{A}\mathbf{y} \pmod q$, hashes message $\mu$ with high bits of $\mathbf{w}$ into sparse challenge $c$, and computes $\mathbf{z} = \mathbf{y} + c\mathbf{s}_1$.
3. **Rejection Sampling ("Fiat-Shamir with Aborts"):** Because $\mathbf{y}$ has bounded range $[-\gamma_1, +\gamma_1]$, if $\mathbf{z}$ happens to exceed safe boundary $\gamma_1 - \beta$, emitting $\mathbf{z}$ would statistically leak the sign/direction of $\mathbf{s}_1$! So the signer **discards that attempt immediately (`ABORT`)** and restarts with a fresh random $\mathbf{y}$ until $|\mathbf{z}|_\infty < \gamma_1 - \beta$ (~`4` average attempts), making accepted signatures mathematically uniform and zero-leakage!
4. **Verifier Evaluates $\mathbf{w}' = \mathbf{A}\mathbf{z} - c\mathbf{t} \pmod q$:**
   $$\mathbf{A}\mathbf{z} - c\mathbf{t} = \mathbf{A}(\mathbf{y} + c\mathbf{s}_1) - c(\mathbf{A}\mathbf{s}_1 + \mathbf{s}_2) = \mathbf{A}\mathbf{y} + c\mathbf{A}\mathbf{s}_1 - c\mathbf{A}\mathbf{s}_1 - c\mathbf{s}_2 = \mathbf{w} - c\mathbf{s}_2 \pmod q$$
   Look at the middle cancellation: $+c\mathbf{A}\mathbf{s}_1$ and $-c\mathbf{A}\mathbf{s}_1$ cancel identically! Only tiny perturbation $-c\mathbf{s}_2$ remains, which compressed hint $\mathbf{h}$ reconciles so high bits $\mathbf{w}_1$ match 100%, passing $H(\mathbf{w}_1 \parallel \mu) == c$!

---

## 3. How `NTT` Accelerates Lattice Math to `~77 µs`

Multiplying two 256-coefficient polynomials via direct schoolbook nested loops requires $256 \times 256 = \mathbf{65,536}$ integer multiplies per polynomial product — repeated across a $6 \times 5$ matrix (`30` pairs = `1,966,080` ops!).

**Number Theoretic Transform (`NTT`):** Think of `NTT` as an exact, lossless **Fast Fourier Transform (`FFT`)** over integers modulo $q = 8,380,417$:
1. **Why $q = 8,380,417$ Was Chosen Specially:** Notice $q - 1 = 8,380,416 = 2^{13} \times 1,023$, so $\mathbb{Z}_q$ contains an exact $512$-th primitive root of unity $\zeta$ satisfying $\zeta^{256} \equiv -1 \pmod q$!
2. **Step 1 (Point-Value Butterfly Transform):** Divide-and-conquer split evaluates every polynomial cleanly at $256$ roots in $O(n \log_2 n) = 256 \times 8 = \mathbf{2,048}$ steps.
3. **Step 2 (Pointwise Multiply):** Multiply two transformed polynomials element-by-element in just **`256`** multiplies instead of `65,536`!
4. **Step 3 (Inverse NTT):** Transforms back into coefficients cleanly in ~`2,048` steps — cutting verification CPU time down to **`~77 microseconds`** in pure Go (`circl/sign/mldsa/mldsa65`).

---

## 4. `ML-KEM-768` Encryption Math (Why Noise Cancels Out Cleanly)

To encrypt a private Shielded Note key (`internal/shielded/note.go`) without meeting Bob offline:
1. Bob creates public key $t = a s + e \pmod q$ using tiny secret $s$ and error $e$.
2. Alice encodes secret bit $m \in \{0, 1\}$ at maximum separation $m \cdot \lfloor q/2 \rceil$, picks small random $r, e_1, e_2$, and computes pair:
   $$u = a r + e_1 \pmod q, \qquad v = t r + e_2 + m \left\lfloor \frac{q}{2} \right\rceil \pmod q$$
3. Bob computes $v - s u \pmod q$:
   $$v - s u = (a s + e) r + e_2 + m \left\lfloor \frac{q}{2} \right\rceil - s(a r + e_1) = m \left\lfloor \frac{q}{2} \right\rceil + \underbrace{(e r + e_2 - s e_1)}_{\text{combined tiny error}}$$
   Since the combined error stays far smaller than $q/4$, Bob rounds cleanly to $0$ or $\lfloor q/2 \rceil$ to recover bit $m$!

---

## 5. Quantum Threat Physics: Shor's Period Finding (`QFT`) vs. Grover's $\sqrt{N}$

| Cryptographic Class | Underlying Math | Best Quantum Algorithm | Why It Breaks or Survives |
|:---|:---|:---|:---|
| **ECC / RSA / DSA** | Modular period $f(x) = g^x \bmod p$ satisfies $f(x+r) = f(x)$ | **Shor's QFT** ($O((\log N)^3)$) | Quantum Fourier Transform puts all $x$ in superposition; constructive interference spikes period $r$ directly, revealing private key! |
| **Lattices (`ML-DSA`, `ML-KEM`)** | Noisy shortest vectors ($M\text{-LWE}, M\text{-SIS}$) | Lattice sieving (`2^192`+) | Adding random error vector $\mathbf{s}_2$ destroys global periodicity; QFT waves stay flat. |
| **Symmetric & Hash (`SHA-3-256`, `AES-256`)** | Non-linear bit diffusion with no cyclic period | **Grover's Search** ($O(\sqrt{N})$) | Unstructured search only halves bit exponent: $2^{256} \to 2^{128}$ security (computationally unbreakable). |

---

## 6. Keccak-`f[1600]` Non-Linearity ($\chi$) & $\text{GF}(2^{128})$ GHASH

### Why `SHA-3-256` Cannot Be Inverted Step-by-Step
Inside each of the 24 Keccak rounds ($\theta \to \rho \to \pi \to \chi \to \iota$), a `1,600`-bit `5 × 5 × 64` state cube mixes bits:
- **Linear steps ($\theta, \rho, \pi$):** Pure XORs, bit rotations, and lane swaps — mathematically **100% invertible** individually!
- **Non-Linear Gate ($\chi$ — The One-Way Trapdoor!):** Combines 3 neighboring columns using an `AND` (`∧`) gate:
  $$\text{new}[x] = a[x] \oplus \Big(\big(\neg b[x+1]\big) \land c[x+2]\Big)$$
  Notice why `AND` destroys reversibility: if $(\neg b) \land c = 0$, there are **3 equally valid input pairs** `(b=1,c=0), (b=1,c=1), (b=0,c=0)`! Across 24 rounds + keeping **512 Capacity bits hidden** (never absorbed directly or output), reversing a 256-bit digest requires brute-forcing $2^{256}$ possibilities.

### $\text{GF}(2^{128})$ GHASH Authentication (`keystore.json`)
After `AES-256` CTR mode encrypts your `4,032`-byte private key, `GHASH` treats each `16`-byte ciphertext block $C_i$ as coefficients of a degree-127 binary polynomial and accumulates tag $T$ over Galois Field $\text{GF}(2^{128})$ modulo irreducible $P(x) = x^{128} + x^7 + x^2 + x + 1$:
$$T = E_K(\text{IV} \| 1) \oplus \sum_{i=1}^{m} C_i \cdot H^{m+1-i} \pmod{P(x)}$$
Modifying a single bit changes $T$ unpredictably across 128 bits, making forged `keystore.json` tampering fail integrity before decryption!

---

## 7. Tokenomics, Dynamic Fee, Consensus, AMM & Trie Proofs

### A. Geometric Hard-Cap Supply Proof (`100,000,000 ONXC`)
With Genesis $G_0 = 10\text{M}$, initial reward $R_0 = 45\text{ ONXC}$, and era interval $E = 1,000,000$ blocks, cumulative minted coins after $K$ eras equal:

$$S(K) = 10\text{M} + 45\text{M} \sum_{i=0}^{K-1} \left(\frac{1}{2}\right)^i = 10\text{M} + 45\text{M} \cdot 2 \left(1 - 2^{-K}\right) = 100\text{M} - 90\text{M} \cdot 2^{-K} < 100,000,000\text{ ONXC}$$

### B. EIP-1559 BaseFee Exponential Congestion Regulator
With block gas limit $500\text{M}$ and target $G_{\text{target}} = 250\text{M}$, `NextBaseFee` updates via discrete clamped proportional controller:

$$F_{n+1} = F_n + \text{clamp}\!\left(F_n \cdot \frac{G_{\text{used}} - G_{\text{target}}}{G_{\text{target}}} \cdot \frac{1}{8},\; -\frac{F_n}{8},\; +\frac{F_n}{8}\right)$$

Notice at continuous `100%` spam saturation ($G_{\text{used}} = 500\text{M}$), $F_n$ compounds at $(1.125)^k$ (`+12.5%` per `2s` block — multiplying `> 3.2x` in 20 seconds and `> 1,100x` in 2 minutes!) until economically pricing out network spam automatically.

### C. BFT Quorum Overlap (Pigeonhole Proof)
For $N$ validators with fault bound $f = \lfloor (N-1)/3 \rfloor \implies 3f + 1 \le N$ and supermajority $Q = \lfloor 2N/3 \rfloor + 1$:
Suppose conflicting blocks $B_1, B_2$ somehow finalize using sets $S_1, S_2$ (`|S1| >= Q`, `|S2| >= Q`). By Inclusion-Exclusion:

$$|S_1 \cap S_2| = |S_1| + |S_2| - |S_1 \cup S_2| \ge 2Q - N > \frac{4N}{3} - N = \frac{N}{3} \ge f$$

Since intersection size strictly exceeds $f$ max traitors, **at least one honest validator belongs to $S_1 \cap S_2$**. Because honest signers persist anti-slashing High-Water Marks, signing both $B_1$ and $B_2$ is impossible!

### D. Constant-Product AMM Slippage Formula ($x \cdot y = k$)
Putting $\Delta x$ tokens into reserve $(x, y)$ keeps invariant $(x + \Delta x)(y - \Delta y) = x \cdot y$. Solving for exact output $\Delta y$:

$$\Delta y = y - \frac{x \cdot y}{x + \Delta x} = \frac{y \cdot \Delta x}{x + \Delta x}$$

Even if $\Delta x \to \infty$, $\frac{\Delta x}{x + \Delta x} < 1$, proving $\Delta y < y$: **an automated pool can never be drained to zero reserve mathematically!**

### E. Sparse Merkle Trie $O(\log_2 \text{Universe})$ Inclusion Proofs
Routing keys via 256 address bits defines a binary tree of `2^256` leaves. Any empty subtree hashes identically to precomputed `zeroHash[depth]`. Proving or disproving ANY account balance requires sending only the **populated sibling hashes along the active 256-bit prefix** (~1 KB) rather than downloading all global state!

> **Key Takeaways**
> - Post-quantum lattice schemes (`ML-DSA-65`, `ML-KEM-768`) replace periodic number-theory groups vulnerable to Shor's QFT with noisy Euclidean lattice rings $R_q = \mathbb{Z}_q[X]/(X^{256}+1)$ accelerated via NTT.
> - Deterministic economics and finality rely on closed-form invariants: geometric halving convergence ($<100\text{M}$ ONXC), bounded $\pm 12.5\%$ EIP-1559 fee updates, and strict BFT quorum intersection ($|S_1 \cap S_2| \ge 2Q - N$).

## Next Steps

- **Walk through hashing visually:** Open [**Chapter 3: Cryptographic Hashing (`SHA-3-256`)**](./01_hashing_and_addresses.md).
- **Trace lattice cancellation step by step:** Read [**Chapter 4: Post-Quantum Signatures (`ML-DSA-65`)**](./02_post_quantum_signatures_mldsa65.md).
