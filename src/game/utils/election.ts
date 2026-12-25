import type { CoalitionId, CoalitionMember, GameState, Party, SocialClass } from '../types';
import { CLASS_INFO } from '../constants';
import { COALITION_DEFS } from '../coalitions';
import { isOrganizationEstablished } from '../organizations';
import { getEffectiveCortes, isRepublicanPartyPresent } from '../politicalEligibility';
import { PARTY_IDS } from '../parties';
import { largestRemainder } from './apportionment';

/** The 1931 Constituent Cortes had 470 seats. */
export const CONSTITUENT_CORTES_SEATS = 470;
/** The 1933 and 1936 Cortes had 473 seats (two more than in 1931). */
export const POST_1933_CORTES_SEATS = 473;

/**
 * Seat total of the Cortes elected in the current cycle.
 * 1931: 470; from the 1933 election onward: 473.
 */
export const getCortesSeatTotal = (state: Pick<GameState, 'year'>): number => (
  state.year >= 1933 ? POST_1933_CORTES_SEATS : CONSTITUENT_CORTES_SEATS
);

export function calculateRawVotes(state: GameState): Record<Party, number> {
  const votes = Object.fromEntries(PARTY_IDS.map(party => [party, 0])) as Record<Party, number>;
  let cntVotes = 0;

  // 1. Calculate raw votes
  for (const classId in state.classes) {
    const classData = state.classes[classId as SocialClass];
    const popWeight = CLASS_INFO[classId as SocialClass].pop;

    for (const party in classData.support) {
      const supportVal = classData.support[party as Party | 'CNT_FAI'];
      const rawVotes = (supportVal / 100) * popWeight;
      
      if (party === 'CNT_FAI') {
        cntVotes += rawVotes;
      } else {
        if (party in votes) {
          votes[party as Party] += rawVotes;
        }
      }
    }
  }

  // 2. Handle CNT-FAI votes
  const cntVoteFraction = (state.cntVotingRate || 0) / 100;
  const actualCntVotes = cntVotes * cntVoteFraction;
  const participation = state.generalElectionSchedule.participation;

  if (actualCntVotes > 0) {
    if (participation === 'abstain' || participation === 'oppose_front') {
      // Deliberately leave the mobilizable CNT electorate outside the ballot.
    } else if (isOrganizationEstablished(state, 'PRRevS')) {
      // Once PRRevS exists it is the CNT electorate's parliamentary vehicle.
      // Even a legacy/invalid save carrying `support_left` must not transfer
      // those votes into friendly republican parties.
      votes['PRRevS'] += actualCntVotes;
    } else {
      const preferredParties: Party[] = participation === 'support_left'
        ? ['PSOE', 'PCE', 'IR', 'UR', 'POUM', 'PS', 'ERC']
        : (Object.keys(state.partyRelations) as Party[]);
      const eligibleParties = preferredParties.filter(p => {
        if (p === 'PRRevS' || p === 'Other') return false;
        const rel = state.partyRelations[p] || 0;
        return participation === 'support_left' ? rel > 40 : rel > 60;
      });

      if (eligibleParties.length > 0) {
        const totalRelation = eligibleParties.reduce((sum, p) => sum + (state.partyRelations[p] || 0), 0);
        if (totalRelation > 0) {
          eligibleParties.forEach(p => {
            const relation = state.partyRelations[p] || 0;
            votes[p] += actualCntVotes * (relation / totalRelation);
          });
        } else {
          eligibleParties.forEach(p => {
            votes[p] += actualCntVotes / eligibleParties.length;
          });
        }
      }
    }
  }

  return votes;
}

export function votesToSeats(votes: Record<Party, number>, totalSeats: number): Record<Party, number> {
  const ordered = Object.fromEntries(PARTY_IDS.map(party => [party, votes[party] ?? 0]));
  return largestRemainder<Party>(ordered, totalSeats) as Record<Party, number>;
}

export function calculateElectionResults(
  state: GameState,
  totalSeats: number = getCortesSeatTotal(state),
): Record<Party, number> {
  const rawVotes = calculateRawVotes(state);
  return votesToSeats(rawVotes, totalSeats);
}

export type GeneralElectionBloc = 'left' | 'center' | 'right' | 'prrevs';

/** Every parliamentary party belongs to exactly one bloc for result comparison. */
export const GENERAL_ELECTION_BLOC_PARTIES: Record<GeneralElectionBloc, readonly Party[]> = {
  left: ['PSOE', 'PCE', 'IR', 'UR', 'POUM', 'PS', 'ERC'],
  center: ['PRR', 'DLR', 'PNV', 'LC', 'Other'],
  right: ['AP', 'FE', 'CT', 'RE'],
  prrevs: ['PRRevS'],
};

export interface GeneralElectionOutcome {
  cortes: Record<Party, number>;
  blocSeats: Record<GeneralElectionBloc, number>;
  totalSeats: number;
  majority: number;
  leadingBloc: GeneralElectionBloc;
  majorityBloc: GeneralElectionBloc | null;
  coalitionCandidates: GeneralElectionCoalitionCandidate[];
  majorityCoalitionIds: CoalitionId[];
  leadingCoalitionId: CoalitionId | null;
  formation: 'majority' | 'hung';
  coalitionId: CoalitionId | null;
  governingSeats: number;
}

export interface GeneralElectionCoalitionCandidate {
  coalitionId: CoalitionId;
  members: CoalitionMember[];
  seats: number;
  hasMajority: boolean;
}

const sumPartySeats = (cortes: Record<Party, number>, parties: readonly Party[]): number => (
  parties.reduce((sum, party) => sum + (cortes[party] || 0), 0)
);

const coalitionMemberSeatParty = (member: CoalitionMember): Party | null => (
  member === 'CNT_FAI' ? 'PRRevS' : member
);

/**
 * Only alliances previously created by a political event may contest ordinary
 * post-1931 elections. The three constitutional coalitions remain on their
 * dedicated story paths and the wartime pact is never an electoral contestant.
 */
export const getGeneralElectionCoalitionCandidates = (
  state: GameState,
  cortes: Record<Party, number> = calculateElectionResults(state),
): GeneralElectionCoalitionCandidate[] => {
  const totalSeats = Object.values(cortes).reduce((sum, seats) => sum + seats, 0);
  const majority = Math.floor(totalSeats / 2) + 1;

  const eventFormedCandidates = state.activeCoalitions
    .flatMap((coalition): GeneralElectionCoalitionCandidate[] => {
      const definition = COALITION_DEFS.find(candidate => candidate.id === coalition.activeId);
      if (definition?.electionRole !== 'event_formed') return [];

      const members = coalition.members ?? definition.members;
      const seatParties = [...new Set(members
        .filter(member => isRepublicanPartyPresent(state, member))
        .map(coalitionMemberSeatParty)
        .filter((party): party is Party => Boolean(party)))];
      const seats = sumPartySeats(cortes, seatParties);
      return [{ coalitionId: coalition.activeId, members, seats, hasMajority: seats >= majority }];
    });

  const prrevsSeats = cortes.PRRevS || 0;
  const prrevsMajorityCandidate: GeneralElectionCoalitionCandidate[] = (
    isOrganizationEstablished(state, 'PRRevS') && prrevsSeats >= majority
  ) ? [{
      coalitionId: 'prrevs_parliamentary_majority',
      members: ['CNT_FAI'],
      seats: prrevsSeats,
      hasMajority: true,
    }] : [];

  return [...eventFormedCandidates, ...prrevsMajorityCandidate]
    .sort((left, right) => right.seats - left.seats);
};

/**
 * Resolve one Cortes into diagnostic blocs and event-formed electoral alliances.
 * Blocs remain useful for presenting the balance of parliament, but they no
 * longer invent a coalition from the year or silently negotiate a government.
 */
export const summarizeGeneralElection = (
  state: GameState,
  cortes: Record<Party, number> = calculateElectionResults(state),
): GeneralElectionOutcome => {
  const blocSeats = Object.fromEntries(
    (Object.entries(GENERAL_ELECTION_BLOC_PARTIES) as [GeneralElectionBloc, readonly Party[]][])
      .map(([bloc, parties]) => [bloc, sumPartySeats(cortes, parties)]),
  ) as Record<GeneralElectionBloc, number>;
  const totalSeats = Object.values(cortes).reduce((sum, seats) => sum + seats, 0);
  const majority = Math.floor(totalSeats / 2) + 1;
  const orderedBlocs = (Object.keys(blocSeats) as GeneralElectionBloc[])
    .sort((left, right) => blocSeats[right] - blocSeats[left]);
  const leadingBloc = orderedBlocs[0];
  const majorityBloc = orderedBlocs.find((bloc) => blocSeats[bloc] >= majority) || null;
  const coalitionCandidates = getGeneralElectionCoalitionCandidates(state, cortes);
  const majorityCoalitionIds = coalitionCandidates
    .filter(candidate => candidate.hasMajority)
    .map(candidate => candidate.coalitionId);
  const leadingCoalition = coalitionCandidates[0] ?? null;
  const leadingMajorityCoalition = coalitionCandidates.find(candidate => candidate.hasMajority) ?? null;

  return {
    cortes,
    blocSeats,
    totalSeats,
    majority,
    leadingBloc,
    majorityBloc,
    coalitionCandidates,
    majorityCoalitionIds,
    leadingCoalitionId: leadingCoalition?.coalitionId ?? null,
    formation: leadingMajorityCoalition ? 'majority' : 'hung',
    coalitionId: leadingMajorityCoalition?.coalitionId ?? leadingCoalition?.coalitionId ?? null,
    governingSeats: leadingMajorityCoalition?.seats ?? leadingCoalition?.seats ?? 0,
  };
};

// PRRevS pledges its whole delegation separately, after the left primary.
// A new party must explicitly declare its preferences or abstention here.
type PresidentialShares = readonly [left: number, center: number, right: number];
const PRESIDENTIAL_SHARES: Record<Exclude<Party, 'PRRevS'>, PresidentialShares> = {
  IR:    [1, 0, 0],
  UR:    [1, 0, 0],
  ERC:   [1, 0, 0],
  PSOE:  [0.55, 0.25, 0.05],
  PCE:   [0.70, 0, 0.05],
  POUM:  [0.50, 0, 0],
  PS:    [0.30, 0.20, 0],
  Other: [0.20, 0.30, 0.20],
  DLR:   [0, 1, 0],
  PNV:   [0, 1, 0],
  LC:    [0, 1, 0],
  PRR:   [0, 0.70, 0.30],
  AP:    [0, 0, 1],
  CT:    [0, 0, 1],
  RE:    [0, 0, 1],
  FE:    [0, 0, 1],
  FET:   [0, 0, 0], // Wartime organization outside the Republican ballot.
};

export function calculatePresidentialVotes(
  state: GameState,
  leftCandidate: 'azana' | 'ramon_franco',  // 第一阶段决定的左翼代表
  activeCandidate: 'left' | 'martinez_barrio' | 'gil_robles' | null  // CNT在第二阶段支持谁
): {
  votes: Record<string, number>;
  deputyVotes: Record<string, number>;
  electorVotes: Record<string, number>;
  prrevsVotes: { deputies: number; electors: number };
  total: number;
  majorityRequired: number;
  hasWinner: boolean;
  winner: string | null;
} {
  // ===== 候选人层票仓初始化 =====
  const deputyVotes: Record<string, number> = { left: 0, martinez_barrio: 0, gil_robles: 0 };
  const electorVotes: Record<string, number> = { left: 0, martinez_barrio: 0, gil_robles: 0 };
  const candidateVotes: Record<string, number> = { left: 0, martinez_barrio: 0, gil_robles: 0 };

  // Use the seated Cortes and a separate, newly elected delegation.
  const cortesVotes = getEffectiveCortes(state);
  const rawVotes = calculateRawVotes(state);
  const electorSeats = getEffectiveCortes(state, votesToSeats(rawVotes, 470));

  // Helper mapping function to aggregate Party seats into Candidates
  const mapPartyToCandidate = (
    partyVotes: Record<Party, number>,
    isElectorLayer: boolean
  ): Record<string, number> => {
    const candidate: Record<string, number> = { left: 0, martinez_barrio: 0, gil_robles: 0 };

    for (const party of Object.keys(PRESIDENTIAL_SHARES) as (keyof typeof PRESIDENTIAL_SHARES)[]) {
      const [left, center, right] = PRESIDENTIAL_SHARES[party];
      const count = partyVotes[party] ?? 0;
      candidate.left += count * left;
      candidate.martinez_barrio += count * center;
      candidate.gil_robles += count * right;
    }

    // Apply lobby modifications to voter share distributions if any
    if (state.campaignLobbyVisited?.lobby_psoe) {
      if (activeCandidate === 'left') {
        // PSOE allocation to left shifts from 55% -> 70%, martinez_barrio from 25% -> 10%
        candidate.left += (partyVotes.PSOE || 0) * 0.15;
        candidate.martinez_barrio -= (partyVotes.PSOE || 0) * 0.15;
      } else if (activeCandidate === 'martinez_barrio') {
        // PSOE allocation to martinez_barrio shifts from 25% -> 40%, left from 55% -> 40%
        candidate.left -= (partyVotes.PSOE || 0) * 0.15;
        candidate.martinez_barrio += (partyVotes.PSOE || 0) * 0.15;
      }
    }

    // 若CNT未参与 -> 中间派因CNT被动中立而在选举人票层获得10票中立好感
    if (isElectorLayer && !state.cntParticipatePresidential) {
      candidate.martinez_barrio += 10;
    }

    // Apply Other voter shifts from lobby_resources
    if (isElectorLayer && state.campaignLobbyVisited?.lobby_resources) {
      // Other votes shift 15 votes towards our selected active candidate
      const actualShift = Math.min(15, (partyVotes.Other || 0) * 0.5); // protect underflow
      if (activeCandidate === 'left') {
        candidate.left += actualShift;
        candidate.martinez_barrio -= actualShift * 0.6;
        candidate.gil_robles -= actualShift * 0.4;
      } else if (activeCandidate === 'martinez_barrio') {
        candidate.martinez_barrio += actualShift;
        candidate.left -= actualShift * 0.5;
        candidate.gil_robles -= actualShift * 0.5;
      } else if (activeCandidate === 'gil_robles') {
        candidate.gil_robles += actualShift;
        candidate.left -= actualShift * 0.5;
        candidate.martinez_barrio -= actualShift * 0.5;
      }
    }

    // Left candidate adjustment
    if (leftCandidate === 'ramon_franco') {
      const rallyEffect = 0.10;
      const alienationEffect = 0.08;
      const originalLeft = candidate.left;
      candidate.left = originalLeft * (1 + rallyEffect - alienationEffect);
      candidate.martinez_barrio += originalLeft * alienationEffect;
    }

    // Apply lobby_r2_martinez_barrio_switch
    if (state.campaignLobbyVisited?.lobby_r2_martinez_barrio_switch && activeCandidate === 'left') {
      candidate.left += candidate.martinez_barrio;
      candidate.martinez_barrio = 0;
    }

    // Apply lobby_r2_gil_robles_allies
    if (state.campaignLobbyVisited?.lobby_r2_gil_robles_allies) {
      if (activeCandidate && activeCandidate !== 'gil_robles') {
        const penalty = Math.min(20, candidate.gil_robles);
        candidate.gil_robles -= penalty;
        candidate[activeCandidate] += penalty;
      }
    }

    return candidate;
  };

  const mappedDeputies = mapPartyToCandidate(cortesVotes, false);
  const mappedElectors = mapPartyToCandidate(electorSeats, true);

  // The moderates and federalists back Ramón Franco if nominated, otherwise Azaña.
  // These pledged votes neither defect under Ramón's modifier nor follow CNT lobbying.
  const prrevsVotes = isRepublicanPartyPresent(state, 'PRRevS')
    ? { deputies: cortesVotes.PRRevS ?? 0, electors: electorSeats.PRRevS ?? 0 }
    : { deputies: 0, electors: 0 };
  mappedDeputies.left += prrevsVotes.deputies;
  mappedElectors.left += prrevsVotes.electors;

  // Apply CNT Participation Bonus ONLY to electors layer (electorVotes)
  if (state.cntParticipatePresidential && activeCandidate) {
    const faistasDissent = state.factions.Faistas.dissent || 0;
    const puristasDissent = state.factions.Puristas.dissent || 0;
    const totalDissent = (faistasDissent + puristasDissent) / 200;
    const discipline = Math.max(0, 1.0 - totalDissent);
    const baseBonus = 30;
    const cntBonus = Math.floor(baseBonus * discipline);

    if (activeCandidate === 'left') {
      mappedElectors.left += cntBonus;
    } else if (activeCandidate === 'martinez_barrio') {
      mappedElectors.martinez_barrio += cntBonus + 5;
    } else if (activeCandidate === 'gil_robles') {
      mappedElectors.gil_robles += Math.floor(cntBonus * 0.1);
    }
  }

  // Apply lobby_erc
  if (state.campaignLobbyVisited?.lobby_erc && activeCandidate) {
    mappedElectors[activeCandidate] += 15;
  }

  // Apply lobby_street
  if (state.campaignLobbyVisited?.lobby_street && activeCandidate) {
    mappedElectors[activeCandidate] += 8;
  }

  // Round results to nearest integers
  for (const k in deputyVotes) {
    deputyVotes[k] = Math.round(mappedDeputies[k]);
    electorVotes[k] = Math.round(mappedElectors[k]);
    candidateVotes[k] = deputyVotes[k] + electorVotes[k];
  }

  const total = 940;
  const majorityRequired = Math.ceil(total * 2 / 3);
  let hasWinner = false;
  let winner: string | null = null;

  for (const k in candidateVotes) {
    if (candidateVotes[k] >= majorityRequired) {
      hasWinner = true;
      winner = k;
    }
  }

  // If we are in round 2 (simple majority), find who has the maximum votes
  if (state.presidentElectionRound === 2) {
    let maxVotes = -1;
    let maxKey = null;
    for (const k in candidateVotes) {
      if (candidateVotes[k] > maxVotes) {
        maxVotes = candidateVotes[k];
        maxKey = k;
      }
    }
    winner = maxKey;
    hasWinner = true;
  }

  return {
    votes: candidateVotes,
    deputyVotes,
    electorVotes,
    prrevsVotes,
    total,
    majorityRequired,
    hasWinner,
    winner
  };
}
