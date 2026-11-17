import type { Discipline, OpenBetaPhoto } from '@/climb/types';

const MEDIA_FIELDS = 'media { id mediaUrl width height username }';

/** Fields we cache for every area. */
const AREA_FIELDS = `
  uuid
  areaName
  gradeContext
  pathTokens
  ancestors
  totalClimbs
  metadata { leaf isBoulder lat lng }
  ${MEDIA_FIELDS}
`;

/** Fields we cache for every climb, so its detail screen works offline. */
const CLIMB_FIELDS = `
  uuid
  name
  fa
  length
  boltsCount
  safety
  type { trad sport tr aid alpine mixed ice snow bouldering deepwatersolo }
  grades { yds french uiaa ewbank vscale font wi }
  content { description location protection }
  pathTokens
  pitches { pitchNumber length boltsCount description grades { yds french uiaa ewbank vscale font wi } }
  ${MEDIA_FIELDS}
`;

export const AREA_QUERY = `
  query Area($uuid: ID) {
    area(uuid: $uuid) {
      ${AREA_FIELDS}
      children { ${AREA_FIELDS} }
      climbs { ${CLIMB_FIELDS} }
    }
  }
`;

export const CLIMB_QUERY = `
  query Climb($uuid: ID) {
    climb(uuid: $uuid) {
      ${CLIMB_FIELDS}
      parent { uuid }
    }
  }
`;

export const SEARCH_AREAS_QUERY = `
  query SearchAreas($match: String!, $limit: Int) {
    areas(filter: { area_name: { match: $match } }, limit: $limit) { ${AREA_FIELDS} }
  }
`;

export const CRAGS_NEAR_QUERY = `
  query CragsNear($lat: Float, $lng: Float, $maxDistance: Int) {
    cragsNear(lnglat: { lat: $lat, lng: $lng }, maxDistance: $maxDistance, includeCrags: true) {
      crags { ${AREA_FIELDS} }
    }
  }
`;

export const COUNTRIES_QUERY = `
  query Countries {
    countries { ${AREA_FIELDS} }
  }
`;

export type RemoteArea = {
  uuid: string;
  areaName: string;
  gradeContext: string | null;
  pathTokens: string[] | null;
  ancestors: string[] | null;
  totalClimbs: number | null;
  metadata: { leaf: boolean; isBoulder: boolean | null; lat: number | null; lng: number | null };
  media: OpenBetaPhoto[] | null;
};

export type RemoteGrades = Partial<Record<'yds' | 'french' | 'uiaa' | 'ewbank' | 'vscale' | 'font' | 'wi', string | null>>;

/** OpenBeta uses -1 for an unknown `length` or `boltsCount`. */
export type RemoteClimb = {
  uuid: string;
  name: string;
  fa: string | null;
  length: number | null;
  boltsCount: number | null;
  safety: string | null;
  type: Partial<Record<Discipline, boolean>> | null;
  grades: RemoteGrades | null;
  content: { description: string | null; location: string | null; protection: string | null } | null;
  pathTokens: string[] | null;
  pitches:
    | { pitchNumber: number; length: number | null; boltsCount: number | null; description: string | null; grades: RemoteGrades | null }[]
    | null;
  /** Missing on climbs cached before photos were fetched. */
  media?: OpenBetaPhoto[] | null;
};

export type AreaQueryResult = {
  area: (RemoteArea & { children: RemoteArea[]; climbs: RemoteClimb[] }) | null;
};
export type ClimbQueryResult = { climb: (RemoteClimb & { parent: { uuid: string } | null }) | null };
export type SearchAreasResult = { areas: RemoteArea[] };
export type CragsNearResult = { cragsNear: { crags: RemoteArea[] | null }[] };
export type CountriesResult = { countries: RemoteArea[] };

/** Adds or updates climbs in a leaf area. A climb whose `id` OpenBeta already has is updated. */
export const UPDATE_CLIMBS_MUTATION = `
  mutation UpdateClimbs($input: UpdateClimbsInput) {
    updateClimbs(input: $input)
  }
`;

export type UpdateClimbsResult = { updateClimbs: string[] | null };
