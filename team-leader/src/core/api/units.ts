import { criteriaFor, evaluate, projectFit } from '../logic/matching';
import { aiOff, read } from '../mocks/flags';
import { d, fitOverrides, projects, units as allUnits } from '../mocks/seed';
import type { Project, PropertyFilters, PropertySearch, Unit } from '../types';
import { NotFoundError, copy, findLead } from './shared';

const norm = (value: string) => value.toLowerCase().replace(/\s/g, '');

export const units = {
  /** Project-level inventory search for the Properties screen. */
  search: (filters: PropertyFilters): Promise<PropertySearch> =>
    read(
      () => {
        const q = filters.q ? norm(filters.q) : '';
        const criteria = filters.leadId ? criteriaFor(findLead(filters.leadId)) : null;
        // Projects with a live unit feed use the best unit-level M4 fit; others an estimate below it.
        const unitFit = new Map<string, number>();
        if (criteria && filters.leadId) {
          for (const u of allUnits) {
            const p = projects.find((x) => x.id === u.projectId);
            if (!p) continue;
            const e = evaluate(criteria, u, p, fitOverrides[`${filters.leadId}:${u.id}`]);
            if (e.hardFilterPass) unitFit.set(p.id, Math.max(unitFit.get(p.id) ?? 0, e.fit));
          }
        }
        const fitFor = (p: Project) => unitFit.get(p.id) ?? (criteria ? Math.round(projectFit(criteria, p) * 0.86 * 100) / 100 : 0);
        const results = projects
          .filter((p) => {
            if (filters.budgetMax && p.fromPrice > filters.budgetMax) return false;
            if (filters.area && p.area !== filters.area) return false;
            if (filters.unitType && !p.unitTypes.includes(filters.unitType)) return false;
            if (filters.bedrooms && filters.unitType === 'villa') return false;
            if (filters.delivery === 'ready' && p.delivery !== null) return false;
            if (typeof filters.delivery === 'number' && (p.delivery === null || p.delivery > filters.delivery)) return false;
            if (q && ![p.name.en, p.name.ar, p.developer.en, p.developer.ar, p.location.en, p.location.ar].some((s) => norm(s).includes(q))) return false;
            return true;
          })
          .map((project) => ({
            project: copy(project),
            fit: criteria
              ? aiOff()
                ? { status: 'unavailable' as const, value: null, modelVersion: 'm4-match-1.2.0' }
                : { status: 'ready' as const, value: fitFor(project), modelVersion: 'm4-match-1.2.0' }
              : null,
          }));
        const sort = filters.sort ?? 'match';
        results.sort((a, b) => {
          if (sort === 'price') return a.project.fromPrice - b.project.fromPrice;
          if (sort === 'delivery') return (a.project.delivery ?? 0) - (b.project.delivery ?? 0);
          return (b.fit?.value ?? 0) - (a.fit?.value ?? 0) || a.project.fromPrice - b.project.fromPrice;
        });
        const developers = new Set(projects.map((p) => p.developer.en)).size;
        return { results, total: results.length, inventory: { projects: projects.length, developers, updatedAt: d(0, 8, 0) } };
      },
      () => ({ results: [], total: 0, inventory: { projects: projects.length, developers: 0, updatedAt: d(0, 8, 0) } }),
    ),

  projects: (): Promise<Project[]> => read(() => copy(projects)),

  get: (unitId: string): Promise<{ unit: Unit; project: Project }> =>
    read(() => {
      const unit = allUnits.find((u) => u.id === unitId);
      const project = unit && projects.find((p) => p.id === unit.projectId);
      if (!unit || !project) throw new NotFoundError(`Unit ${unitId}`);
      return { unit: copy(unit), project: copy(project) };
    }),

  forProject: (projectId: string): Promise<Unit[]> => read(() => copy(allUnits.filter((u) => u.projectId === projectId))),

  all: (): Promise<Unit[]> => read(() => copy(allUnits)),
};
