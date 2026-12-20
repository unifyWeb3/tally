// The ONLY module that imports the maintainers' answer key. It reveals the truth for a call
// that is already sealed in the record: it refuses anything without a seq and hash.
import answerKey from './data/answer-key.json';

/**
 * @param sealedCall a record returned by store.append() (has seq and hash)
 * @param sample     the project's sample map { created: { sampleId: issueKey } }
 * @returns { priority, duplicateOf (Jira key in this site or null), sourceKey, duplicateOfSourceKey } or null
 */
export function revealFor(sealedCall, sample) {
  if (!sealedCall || !Number.isInteger(sealedCall.seq) || typeof sealedCall.hash !== 'string' || sealedCall.kind !== 'call') {
    throw new Error('reveal refused: call is not sealed');
  }
  const a = sealedCall.sampleId ? answerKey.answers[sealedCall.sampleId] : null;
  if (!a) return null;
  return {
    priority: a.priority,
    duplicateOf: a.duplicateOfSampleId ? sample?.created?.[a.duplicateOfSampleId] || null : null,
    sourceKey: a.sourceKey,
    duplicateOfSourceKey: a.duplicateOfSourceKey || null,
  };
}

export const SAMPLE_SOURCE = { project: answerKey.project, fetchedAt: answerKey.fetchedAt };
