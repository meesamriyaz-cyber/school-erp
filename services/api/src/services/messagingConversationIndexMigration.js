export const LEGACY_CONVERSATION_INDEX_NAME = "unique_student_guardian_teacher_conversation";
export const UNIFIED_CONVERSATION_INDEX_NAME = "unique_parent_teacher_conversation_legacy_only";

export const LEGACY_CONVERSATION_INDEX_KEYS = Object.freeze({
  tenantId: 1,
  studentId: 1,
  guardianId: 1,
  teacherUserId: 1,
});

export const UNIFIED_CONVERSATION_INDEX_OPTIONS = Object.freeze({
  unique: true,
  name: UNIFIED_CONVERSATION_INDEX_NAME,
  partialFilterExpression: {
    $or: [
      { type: "parent_teacher" },
      { type: { $exists: false } },
    ],
  },
});

const stable = (value) => {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
  }
  return value;
};

export const hasExpectedLegacyIndex = (indexes) => indexes.some((index) =>
  index.name === LEGACY_CONVERSATION_INDEX_NAME
  && index.unique === true
  && JSON.stringify(stable(index.key)) === JSON.stringify(stable(LEGACY_CONVERSATION_INDEX_KEYS))
);

export const hasExpectedUnifiedIndex = (indexes) => indexes.some((index) =>
  index.name === UNIFIED_CONVERSATION_INDEX_NAME
  && index.unique === true
  && JSON.stringify(stable(index.key)) === JSON.stringify(stable(LEGACY_CONVERSATION_INDEX_KEYS))
  && JSON.stringify(stable(index.partialFilterExpression))
    === JSON.stringify(stable(UNIFIED_CONVERSATION_INDEX_OPTIONS.partialFilterExpression))
);

export const inspectConversationIndexState = (indexes) => {
  const legacyNamed = indexes.find((index) => index.name === LEGACY_CONVERSATION_INDEX_NAME);
  const unifiedNamed = indexes.find((index) => index.name === UNIFIED_CONVERSATION_INDEX_NAME);
  const sameKeyIndexes = indexes.filter((index) =>
    JSON.stringify(stable(index.key)) === JSON.stringify(stable(LEGACY_CONVERSATION_INDEX_KEYS))
  );

  if (legacyNamed && !hasExpectedLegacyIndex(indexes)) {
    return { safe: false, reason: "The legacy index name exists with an unexpected definition." };
  }
  if (unifiedNamed && !hasExpectedUnifiedIndex(indexes)) {
    return { safe: false, reason: "The replacement index name exists with an unexpected definition." };
  }
  if (sameKeyIndexes.some((index) =>
    index.name !== LEGACY_CONVERSATION_INDEX_NAME
    && index.name !== UNIFIED_CONVERSATION_INDEX_NAME
    && index.unique === true
  )) {
    return { safe: false, reason: "An additional unique index uses the legacy conversation key; manual review is required." };
  }
  if (!legacyNamed && !unifiedNamed) {
    return { safe: false, reason: "Neither the expected legacy index nor the verified replacement index exists." };
  }

  return {
    safe: true,
    alreadyMigrated: !legacyNamed && Boolean(unifiedNamed),
    createReplacement: !unifiedNamed,
    dropLegacy: Boolean(legacyNamed),
  };
};

export const LEGACY_DUPLICATE_PIPELINE = Object.freeze([
  {
    $match: {
      $or: [
        { type: "parent_teacher" },
        { type: { $exists: false } },
      ],
    },
  },
  {
    $group: {
      _id: {
        tenantId: "$tenantId",
        studentId: "$studentId",
        guardianId: "$guardianId",
        teacherUserId: "$teacherUserId",
      },
      count: { $sum: 1 },
      conversationIds: { $push: "$_id" },
    },
  },
  { $match: { count: { $gt: 1 } } },
]);
