import type { Project, ProjectResult, PropertyFilters, PropertySearch, Unit } from '../../types';
import {
  areaKeyToString,
  mapProjectSummary,
  mapPropertyToUnit,
  toNumber,
  toPropertyType,
  toUnitType,
  type BackendPropertyDto,
  type BackendPropertyMatchDto,
} from './mappers';
import { liveHttp } from './session';

interface PropertyListResponseDto {
  items: BackendPropertyDto[];
  page: number;
  limit: number;
  total: number;
}

function aggregateProjects(items: BackendPropertyDto[]): Project[] {
  const byProject = new Map<string, { project: Project; types: Set<Project['unitTypes'][number]>; minPrice: number }>();
  for (const item of items) {
    const unitType = toUnitType(item.propertyType);
    const price = toNumber(item.priceMin);
    const existing = byProject.get(item.project.id);
    if (!existing) {
      const mapped = mapProjectSummary(item.project, item);
      byProject.set(item.project.id, { project: mapped, types: new Set([unitType]), minPrice: price });
    } else {
      existing.types.add(unitType);
      if (price > 0 && (existing.minPrice === 0 || price < existing.minPrice)) {
        existing.minPrice = price;
      }
    }
  }
  return Array.from(byProject.values()).map(({ project, types, minPrice }) => ({
    ...project,
    unitTypes: [...types],
    fromPrice: minPrice,
  }));
}

export const units = {
  search: async (filters: PropertyFilters): Promise<PropertySearch> => {
    const deliveryBefore =
      filters.delivery === 'ready'
        ? new Date().toISOString()
        : typeof filters.delivery === 'number'
          ? `${filters.delivery}-12-31T23:59:59.000Z`
          : undefined;

    const [res, matches] = await Promise.all([
      liveHttp.get<PropertyListResponseDto>('/properties', {
        q: filters.q,
        area: filters.area ? areaKeyToString(filters.area) : undefined,
        propertyType: filters.unitType ? toPropertyType(filters.unitType) : undefined,
        bedroomsMin: filters.bedrooms,
        priceMin: filters.budgetMin,
        priceMax: filters.budgetMax,
        deliveryBefore,
        sortBy: filters.sort === 'price' ? 'price' : filters.sort === 'delivery' ? 'deliveryDate' : 'createdAt',
        order: filters.sort === 'price' || filters.sort === 'delivery' ? 'asc' : 'desc',
        limit: 50,
      }),
      filters.leadId
        ? liveHttp.get<BackendPropertyMatchDto[]>(`/leads/${filters.leadId}/property-matches`, { includeShared: true, limit: 50 }).catch(() => [])
        : Promise.resolve([]),
    ]);

    const projectFit = new Map<string, number>();
    for (const m of matches) {
      const ratio = Math.max(0, Math.min(1, m.score / 100));
      projectFit.set(m.property.project.id, Math.max(projectFit.get(m.property.project.id) ?? 0, ratio));
    }

    const projects = aggregateProjects(res.items);
    const results: ProjectResult[] = projects.map((project) => {
      const fitValue = projectFit.get(project.id);
      return {
        project,
        fit: filters.leadId
          ? {
              status: fitValue !== undefined ? 'ready' : 'unavailable',
              value: fitValue ?? null,
              modelVersion: 'crm-rules',
            }
          : null,
      };
    });

    const sort = filters.sort ?? 'match';
    results.sort((a, b) => {
      if (sort === 'price') return a.project.fromPrice - b.project.fromPrice;
      if (sort === 'delivery') return (a.project.delivery ?? 0) - (b.project.delivery ?? 0);
      return (b.fit?.value ?? 0) - (a.fit?.value ?? 0) || a.project.fromPrice - b.project.fromPrice;
    });

    const developers = new Set(projects.map((p) => p.developer.en)).size;
    return {
      results,
      total: results.length,
      inventory: { projects: projects.length, developers, updatedAt: new Date().toISOString() },
    };
  },

  projects: async (): Promise<Project[]> => {
    const res = await liveHttp.get<PropertyListResponseDto>('/properties', { limit: 50 });
    return aggregateProjects(res.items);
  },

  get: async (unitId: string): Promise<{ unit: Unit; project: Project }> => {
    const prop = await liveHttp.get<BackendPropertyDto>(`/properties/${unitId}`);
    return {
      unit: mapPropertyToUnit(prop),
      project: mapProjectSummary(prop.project, prop),
    };
  },

  forProject: async (projectId: string): Promise<Unit[]> => {
    const res = await liveHttp.get<PropertyListResponseDto>('/properties', { limit: 50 });
    return res.items.filter((p) => p.project.id === projectId).map(mapPropertyToUnit);
  },

  all: async (): Promise<Unit[]> => {
    const res = await liveHttp.get<PropertyListResponseDto>('/properties', { limit: 50 });
    return res.items.map(mapPropertyToUnit);
  },
};
