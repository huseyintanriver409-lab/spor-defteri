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

export function prepareExerciseOptions(
  items: readonly ExerciseOption[],
  lang: Lang,
): ExerciseOption[] {
  return [...items]
    .map(item => ({
      ...item,
      foldedName: searchFold(item.name),
      searchHaystack: searchFold(
        `${item.name} ${exerciseSearchText(item.name)} ${item.group} ${groupLabel(item.group)}`,
      ),
    }))
    .sort((a, b) => {
      if (a.isFav !== b.isFav) return a.isFav ? -1 : 1;
      return a.name.localeCompare(b.name, lang);
    });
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
    return base.sort((a, b) => {
      if (a.isFav !== b.isFav) return a.isFav ? -1 : 1;
      return a.name.localeCompare(b.name, lang);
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
