"""Resolve <<<<<<< ======= >>>>>>> markers: keep second side (Stashed), except tsconfig.base.json (NodeNext)."""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# Prefer first side (upstream) for these paths
PREFER_FIRST = {
    ROOT / "packages" / "uniswapx-sdk" / "tsconfig.base.json",
}


def resolve_text(text: str, prefer_second: bool) -> str:
    lines = text.splitlines(keepends=True)
    out: list[str] = []
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.startswith("<<<<<<< "):
            i += 1
            first: list[str] = []
            while i < len(lines) and not lines[i].startswith("======="):
                first.append(lines[i])
                i += 1
            if i >= len(lines):
                raise ValueError("missing =======")
            i += 1
            second: list[str] = []
            while i < len(lines) and not lines[i].startswith(">>>>>>>"):
                second.append(lines[i])
                i += 1
            if i >= len(lines):
                raise ValueError("missing >>>>>>>")
            i += 1
            out.extend(second if prefer_second else first)
        else:
            out.append(line)
            i += 1
    return "".join(out)


def main() -> None:
    # Explicit list: fast on Windows (avoids huge rglob).
    rels = [
        "packages/uniswapx-sdk/tsconfig.base.json",
        "packages/uniswapx-sdk/src/utils/order.ts",
        "packages/uniswapx-sdk/src/utils/order.test.ts",
        "packages/uniswapx-sdk/src/utils/multicall.ts",
        "packages/uniswapx-sdk/src/utils/index.ts",
        "packages/uniswapx-sdk/src/utils/dutchDecay.test.ts",
        "packages/uniswapx-sdk/src/utils/OrderValidator.ts",
        "packages/uniswapx-sdk/src/utils/OrderQuoter.ts",
        "packages/uniswapx-sdk/src/utils/NonceManager.ts",
        "packages/uniswapx-sdk/src/utils/NonceManager.test.ts",
        "packages/uniswapx-sdk/src/trade/index.ts",
        "packages/uniswapx-sdk/src/trade/V3DutchOrderTrade.ts",
        "packages/uniswapx-sdk/src/trade/V2DutchOrderTrade.ts",
        "packages/uniswapx-sdk/src/trade/V2DutchOrderTrade.test.ts",
        "packages/uniswapx-sdk/src/trade/RelayOrderTrade.ts",
        "packages/uniswapx-sdk/src/trade/RelayOrderTrade.test.ts",
        "packages/uniswapx-sdk/src/trade/PriorityOrderTrade.ts",
        "packages/uniswapx-sdk/src/trade/DutchOrderTrade.ts",
        "packages/uniswapx-sdk/src/trade/DutchOrderTrade.test.ts",
        "packages/uniswapx-sdk/src/order/validation.ts",
        "packages/uniswapx-sdk/src/order/validation.test.ts",
        "packages/uniswapx-sdk/src/order/types.ts",
        "packages/uniswapx-sdk/src/order/index.ts",
        "packages/uniswapx-sdk/src/order/V2DutchOrder.ts",
        "packages/uniswapx-sdk/src/order/V2DutchOrder.test.ts",
        "packages/uniswapx-sdk/src/order/RelayOrder.ts",
        "packages/uniswapx-sdk/src/order/RelayOrder.test.ts",
        "packages/uniswapx-sdk/src/order/PriorityOrder.ts",
        "packages/uniswapx-sdk/src/order/DutchOrder.ts",
        "packages/uniswapx-sdk/src/order/DutchOrder.test.ts",
        "packages/uniswapx-sdk/src/index.ts",
        "packages/uniswapx-sdk/src/constants.test.ts",
        "packages/uniswapx-sdk/src/builder/index.ts",
        "packages/uniswapx-sdk/src/builder/V2DutchOrderBuilder.ts",
        "packages/uniswapx-sdk/src/builder/V2DutchOrderBuilder.test.ts",
        "packages/uniswapx-sdk/src/builder/RelayOrderBuilder.ts",
        "packages/uniswapx-sdk/src/builder/RelayOrderBuilder.test.ts",
        "packages/uniswapx-sdk/src/builder/OrderBuilder.ts",
        "packages/uniswapx-sdk/src/builder/DutchOrderBuilder.ts",
        "packages/uniswapx-sdk/src/builder/DutchOrderBuilder.test.ts",
        "packages/router-sdk/src/swapRouter.ts",
        "packages/router-sdk/src/paymentsExtended.ts",
        "packages/router-sdk/src/multicallExtended.ts",
        "packages/router-sdk/src/approveAndCall.ts",
        "packages/uniswap/tsconfig.json",
        "packages/uniswap/src/components/dropdowns/ActionSheetDropdown.tsx",
        "apps/web/craco.config.cjs",
        "apps/extension/webpack.config.js",
    ]
    paths = [ROOT / r for r in rels]

    n = 0
    for p in paths:
        if not p.is_file():
            continue
        t = p.read_text(encoding="utf-8")
        if "<<<<<<< " not in t:
            continue
        prefer_second = p.resolve() not in PREFER_FIRST
        new = resolve_text(t, prefer_second=prefer_second)
        if "<<<<<<< " in new:
            raise SystemExit(f"still conflict markers: {p.relative_to(ROOT)}")
        p.write_text(new, encoding="utf-8", newline="\n")
        print("resolved", p.relative_to(ROOT))
        n += 1

    print("done", n)


if __name__ == "__main__":
    main()
