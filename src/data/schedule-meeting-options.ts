import hierarchy from "./service-hierarchy.json";

export type ScheduleMeetingCategory = {
  title: string;
  services: string[];
};

export const scheduleMeetingCategories: ScheduleMeetingCategory[] = hierarchy.map((category) => ({
  title: category.title,
  services: Array.from(
    new Set(category.subServices.flatMap((subService) => subService.children)),
  ),
}));

export const scheduleMeetingCategoryTitles = scheduleMeetingCategories.map(
  (category) => category.title,
);

export function servicesForScheduleMeetingCategory(category: string) {
  return (
    scheduleMeetingCategories.find((item) => item.title === category)?.services ??
    []
  );
}
