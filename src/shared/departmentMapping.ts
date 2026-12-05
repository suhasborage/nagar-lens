import type { IssueCategory } from './types.ts';

export interface GenericDepartmentMapping {
  category: IssueCategory;
  genericDepartment: string;
  typicalScope: string;
  verificationHint: string;
}

export const GENERIC_DEPARTMENT_MAPPINGS: Record<IssueCategory, GenericDepartmentMapping> = {
  road_surface: {
    category: 'road_surface',
    genericDepartment: 'Municipal Roads & Engineering Department (generic category)',
    typicalScope: 'Carriageway potholes, broken asphalt, uneven road patches, and surface repairs.',
    verificationHint:
      'Confirm whether the stretch falls under your local Municipal Corporation, Nagar Palika, PWD, or National Highway authority.',
  },
  footpath_sidewalk: {
    category: 'footpath_sidewalk',
    genericDepartment: 'Municipal Roads, Footpaths & Pedestrian Infrastructure Wing (generic category)',
    typicalScope: 'Broken paving slabs, missing kerb stones, collapsed footpath edges, and pedestrian corridor maintenance.',
    verificationHint:
      'Verify the local ward office or municipal roads wing responsible for this street segment.',
  },
  drainage_waterlogging: {
    category: 'drainage_waterlogging',
    genericDepartment: 'Stormwater Drainage & Sewerage Department (generic category)',
    typicalScope: 'Blocked storm drains, overflowing chambers, missing drain covers, and standing water on public roads.',
    verificationHint:
      'Check whether stormwater drains in this locality are managed by the municipal drainage wing or a water/sewerage board.',
  },
  waste_sanitation: {
    category: 'waste_sanitation',
    genericDepartment: 'Solid Waste Management & Public Sanitation Department (generic category)',
    typicalScope: 'Uncollected garbage dumps, overflowing community bins, and street cleanliness hazards.',
    verificationHint:
      'Confirm the ward sanitary inspector or municipal Swachhata / solid-waste grievance portal for your city.',
  },
  street_lighting: {
    category: 'street_lighting',
    genericDepartment: 'Municipal Electrical / Street Lighting Department (generic category)',
    typicalScope: 'Non-functional streetlights, damaged poles, exposed lamp fixtures, and dark pedestrian stretches.',
    verificationHint:
      'Check whether street lighting on this road is maintained by the municipal electrical wing or local power utility.',
  },
  accessibility_barrier: {
    category: 'accessibility_barrier',
    genericDepartment: 'Municipal Roads, Pedestrian Mobility & Urban Accessibility Cell (generic category)',
    typicalScope: 'Blocked or missing wheelchair ramps, damaged tactile paving, abrupt steps, and narrow/obstructed walkways.',
    verificationHint:
      'Verify the municipal roads/ward office or public building management responsible for accessible pedestrian infrastructure.',
  },
  public_utility_hazard: {
    category: 'public_utility_hazard',
    genericDepartment: 'Local Electricity / Water / Telecom Utility & Municipal Safety Wing (generic category)',
    typicalScope: 'Hanging cables, open utility junction boxes, leaking public pipelines, or unbarricaded utility pits.',
    verificationHint:
      'For live electrical hazards, contact your local electricity distribution utility emergency helpline directly rather than waiting on a portal.',
  },
  traffic_signage: {
    category: 'traffic_signage',
    genericDepartment: 'Traffic Police & Municipal Traffic Engineering Cell (generic category)',
    typicalScope: 'Faded zebra crossings, obscured or fallen road signs, broken signals, and unsafe intersection markings.',
    verificationHint:
      'Confirm whether road markings and signals are jointly managed by the local Traffic Police and municipal traffic wing.',
  },
  encroachment_obstruction: {
    category: 'encroachment_obstruction',
    genericDepartment: 'Municipal Anti-Encroachment / Ward Enforcement Wing (generic category)',
    typicalScope: 'Permanent or recurring physical obstructions blocking public footpaths, crossings, or sightlines.',
    verificationHint:
      'Verify the relevant local ward office or municipal estate/enforcement department.',
  },
  other: {
    category: 'other',
    genericDepartment: 'Local Municipal General Grievance / Ward Office (generic category)',
    typicalScope: 'General public-space maintenance and neighborhood civic infrastructure issues.',
    verificationHint:
      'Confirm your city municipal grievance portal or local ward office before filing.',
  },
};

export function getGenericDepartmentMapping(category: IssueCategory): GenericDepartmentMapping {
  return GENERIC_DEPARTMENT_MAPPINGS[category] || GENERIC_DEPARTMENT_MAPPINGS.other;
}
