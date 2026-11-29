export const CHIP_ROW =
  "flex flex-nowrap gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:flex-wrap md:overflow-visible md:pb-0";

export const DESKTOP_TABLE =
  "hidden max-w-full overflow-hidden rounded-xl border border-slate-200 bg-white md:block";

export const MOBILE_CARDS = "space-y-3 md:hidden";

/** Phone list: flat rows split by hairlines, inside one surface. */
export const MOBILE_LIST = "divide-y divide-slate-100 md:hidden";

export const TABLE_SCROLL =
  "max-w-full overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]";

export const PAGINATION_ROW =
  "flex flex-col gap-3 border-t border-slate-200 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between";

export function chipClass(active: boolean) {
  return `whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${
    active
      ? "bg-slate-900 text-white ring-slate-900"
      : "bg-white text-slate-700 ring-slate-200 hover:text-slate-900 hover:ring-slate-300"
  }`;
}
