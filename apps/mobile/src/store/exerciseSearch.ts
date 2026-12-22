import { searchFold, type Lang } from "@spor-defteri/core/i18n";
import { groupLabel } from "@spor-defteri/core/library";
import { exerciseSearchText } from "@spor-defteri/core/names";

export const ALL_GROUP = "__ALL__";

export interface ExerciseOption {
  name: string;
  group: string;
  isCustom: boolean;
  isFav: boolean;
  foldedName?: string;
  searchHaystack?: string;
}

let catalog: { key: string; sorted: ExerciseOption[] } | null = null;

const collators = new Map<Lang, Intl.Collator>();

/**
 * Hermes'te `localeCompare(b, lang)` her çağrıda yeni sıralayıcı kurar; tüm kataloğu
 * sıralamak Android'de saniyeler sürer. Sıralayıcı dil başına bir kez kurulur.
 */
export function nameComparer(lang: Lang): (a: string, b: string) => number {
  let collator = collators.get(lang);
  if (!collator) {
    collator = new Intl.Collator(lang);
    collators.set(lang, collator);
  }
  return collator.compare;
}

export function prepareExerciseOptions(
  items: readonly ExerciseOption[],
  lang: Lang,
): ExerciseOption[] {
  // Ad/grup listesi ve dil aynıysa katlama ve sıralama yeniden yapılmaz; favoriler sonradan ayrılır.
  const key = [lang, ...items.map(x => `${x.name}\t${x.group}\t${x.isCustom}`)].join("\n");
  if (catalog?.key !== key) {
    const compare = nameComparer(lang);
    catalog = {
      key,
      sorted: items
        .map(item => ({
          ...item,
          foldedName: searchFold(item.name),
          searchHaystack: searchFold(
            `${item.name} ${exerciseSearchText(item.name)} ${item.group} ${groupLabel(item.group)}`,
          ),
        }))
        .sort((a, b) => compare(a.name, b.name)),
    };
  }
  const favs = new Set(items.filter(x => x.isFav).map(x => x.name));
  const options = catalog.sorted.map(x => ({ ...x, isFav: favs.has(x.name) }));
  return [...options.filter(x => x.isFav), ...options.filter(x => !x.isFav)];
}

export interface ExerciseSearchParams {
  query: string;
  groupFilter: string;
  onlyFavs: boolean;
  lang: Lang;
}

function matchesActiveFilters(
  item: ExerciseOption,
  groupFilter: string,
  onlyFavs: boolean,
): boolean {
  const hasGroup = groupFilter !== ALL_GROUP;
  if (!hasGroup && !onlyFavs) return false;
  if (hasGroup && item.group !== groupFilter) return false;
  if (onlyFavs && !item.isFav) return false;
  return true;
}

/**
 * Hareket listesini filtreler ve sıralar (ön-hesaplanmış searchHaystack/foldedName varsa <1ms).
 * - Boş sorguda aktif `onlyFavs` ve `groupFilter` kısıtlarını aynen uygular.
 * - Arama metni varken çok kelimeli (token bazlı) aramayı tüm hareketlerde çalıştırır
 *   (ad, alias `exerciseSearchText`, ham grup adı ve yerelleştirilmiş `groupLabel` üzerinde);
 *   aktif grup/favori filtrelerine uyan eşleşmeleri üstte sıralar.
 */
export function filterExercises(
  allExercises: readonly ExerciseOption[],
  params: ExerciseSearchParams,
): ExerciseOption[] {
  const { query, groupFilter, onlyFavs, lang } = params;
  const trimmed = String(query || "").trim();
  const foldedQuery = trimmed ? searchFold(trimmed) : "";
  const tokens = foldedQuery ? foldedQuery.split(/\s+/).filter(Boolean) : [];

  if (tokens.length === 0) {
    const base = allExercises.filter(item => {
      if (onlyFavs && !item.isFav) return false;
      if (groupFilter !== ALL_GROUP && item.group !== groupFilter) return false;
      return true;
    });
    if (base.length > 0 && base[0].foldedName !== undefined) return base;
    const compare = nameComparer(lang);
    return base.sort((a, b) => {
      if (a.isFav !== b.isFav) return a.isFav ? -1 : 1;
      return compare(a.name, b.name);
    });
  }

  const matched = allExercises.filter(item => {
    const haystack =
      item.searchHaystack ??
      searchFold(
        `${item.name} ${exerciseSearchText(item.name)} ${item.group} ${groupLabel(item.group)}`,
      );
    return tokens.every(tok => haystack.includes(tok));
  });

  return matched.sort((a, b) => {
    const aActive = matchesActiveFilters(a, groupFilter, onlyFavs);
    const bActive = matchesActiveFilters(b, groupFilter, onlyFavs);
    if (aActive !== bActive) return aActive ? -1 : 1;

    const aFold = a.foldedName ?? searchFold(a.name);
    const bFold = b.foldedName ?? searchFold(b.name);
    const aStarts = aFold.startsWith(foldedQuery);
    const bStarts = bFold.startsWith(foldedQuery);
    if (aStarts !== bStarts) return aStarts ? -1 : 1;

    if (a.isFav !== b.isFav) return a.isFav ? -1 : 1;
    return aFold < bFold ? -1 : aFold > bFold ? 1 : 0;
  });
}
