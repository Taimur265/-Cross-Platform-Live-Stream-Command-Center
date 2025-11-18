import { config } from '../config';
import { logger } from '../utils/logger';
import { query } from '../database';
import {
  ChatMessage,
  ModerationRule,
  ModerationAction,
  ModerationActionLog,
  Platform,
} from '../types';
import { publish, CHANNELS } from './redis';
import { v4 as uuidv4 } from 'uuid';

// Load rules from database
let moderationRules: ModerationRule[] = [];

export async function loadModerationRules(userId: string): Promise<void> {
  const result = await query(
    'SELECT * FROM moderation_rules WHERE user_id = $1 AND is_active = true',
    [userId]
  );

  moderationRules = result.rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    name: row.name,
    ruleType: row.rule_type,
    pattern: row.pattern,
    action: row.action,
    isActive: row.is_active,
    matchCount: row.match_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));

  logger.info(`Loaded ${moderationRules.length} moderation rules for user ${userId}`);
}

export function getModerationRules(): ModerationRule[] {
  return moderationRules;
}

// Check message against all rules
export async function moderateMessage(
  message: ChatMessage,
  sessionId: string
): Promise<{ shouldBlock: boolean; action?: ModerationAction; rule?: ModerationRule }> {
  for (const rule of moderationRules) {
    const matches = checkRule(message.content, rule);

    if (matches) {
      // Increment match count
      await query(
        'UPDATE moderation_rules SET match_count = match_count + 1 WHERE id = $1',
        [rule.id]
      );

      // Log the action
      const actionLog: ModerationActionLog = {
        id: uuidv4(),
        sessionId,
        targetUserId: message.authorId,
        targetUsername: message.authorName,
        platform: message.platform,
        action: rule.action,
        reason: `Matched rule: ${rule.name}`,
        ruleId: rule.id,
        moderatorType: 'auto',
        timestamp: new Date(),
      };

      await logModerationAction(actionLog);
      await publish(CHANNELS.MODERATION_ACTION, { action: actionLog, sessionId });

      return { shouldBlock: true, action: rule.action, rule };
    }
  }

  // Check AI toxicity if enabled
  if (config.perspectiveApiKey) {
    const toxicityScore = await checkToxicity(message.content);
    if (toxicityScore > 0.8) {
      const actionLog: ModerationActionLog = {
        id: uuidv4(),
        sessionId,
        targetUserId: message.authorId,
        targetUsername: message.authorName,
        platform: message.platform,
        action: 'flag',
        reason: `AI detected high toxicity (${(toxicityScore * 100).toFixed(1)}%)`,
        moderatorType: 'auto',
        timestamp: new Date(),
      };

      await logModerationAction(actionLog);
      await publish(CHANNELS.MODERATION_ACTION, { action: actionLog, sessionId });

      return { shouldBlock: true, action: 'flag' };
    }
  }

  return { shouldBlock: false };
}

function checkRule(content: string, rule: ModerationRule): boolean {
  const lowerContent = content.toLowerCase();

  switch (rule.ruleType) {
    case 'word':
      // Simple word matching (case-insensitive)
      const words = rule.pattern.toLowerCase().split(',').map((w) => w.trim());
      return words.some((word) => lowerContent.includes(word));

    case 'regex':
      try {
        const regex = new RegExp(rule.pattern, 'i');
        return regex.test(content);
      } catch (error) {
        logger.error(`Invalid regex pattern in rule ${rule.id}:`, error);
        return false;
      }

    case 'ai':
      // AI-based rules are handled separately
      return false;

    default:
      return false;
  }
}

// Spam detection
export function isSpam(
  message: ChatMessage,
  recentMessages: ChatMessage[]
): { isSpam: boolean; reason?: string } {
  // Check for repeat messages
  const sameAuthorMessages = recentMessages.filter(
    (m) => m.authorId === message.authorId && m.platform === message.platform
  );

  const duplicates = sameAuthorMessages.filter(
    (m) => m.content === message.content
  );

  if (duplicates.length >= 3) {
    return { isSpam: true, reason: 'Repeat message spam' };
  }

  // Check for excessive caps
  const capsRatio = (message.content.match(/[A-Z]/g) || []).length / message.content.length;
  if (capsRatio > 0.7 && message.content.length > 10) {
    return { isSpam: true, reason: 'Excessive caps' };
  }

  // Check for emoji spam
  const emojiRegex = /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}]/gu;
  const emojiCount = (message.content.match(emojiRegex) || []).length;
  if (emojiCount > 15) {
    return { isSpam: true, reason: 'Emoji spam' };
  }

  // Check for message rate limiting
  const oneMinuteAgo = new Date(Date.now() - 60000);
  const recentFromUser = sameAuthorMessages.filter(
    (m) => m.timestamp > oneMinuteAgo
  );

  if (recentFromUser.length > 10) {
    return { isSpam: true, reason: 'Message rate limit exceeded' };
  }

  return { isSpam: false };
}

// Link filtering
export function containsBlockedLink(
  content: string,
  whitelist: string[] = []
): boolean {
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const urls = content.match(urlRegex);

  if (!urls) return false;

  for (const url of urls) {
    const isWhitelisted = whitelist.some((domain) =>
      url.toLowerCase().includes(domain.toLowerCase())
    );

    if (!isWhitelisted) {
      return true;
    }
  }

  return false;
}

// AI toxicity detection using Perspective API
async function checkToxicity(text: string): Promise<number> {
  if (!config.perspectiveApiKey) {
    return 0;
  }

  try {
    const response = await fetch(
      `https://commentanalyzer.googleapis.com/v1alpha1/comments:analyze?key=${config.perspectiveApiKey}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          comment: { text },
          languages: ['en'],
          requestedAttributes: {
            TOXICITY: {},
            SEVERE_TOXICITY: {},
            IDENTITY_ATTACK: {},
            INSULT: {},
            PROFANITY: {},
            THREAT: {},
          },
        }),
      }
    );

    const data = await response.json();
    const toxicity =
      data.attributeScores?.TOXICITY?.summaryScore?.value || 0;

    return toxicity;
  } catch (error) {
    logger.error('Error checking toxicity:', error);
    return 0;
  }
}

// Log moderation action to database
export async function logModerationAction(
  action: ModerationActionLog
): Promise<void> {
  await query(
    `INSERT INTO moderation_actions
     (id, session_id, target_user_id, target_username, platform, action, reason, rule_id, moderator_type, moderator_id, timestamp)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      action.id,
      action.sessionId,
      action.targetUserId,
      action.targetUsername,
      action.platform,
      action.action,
      action.reason,
      action.ruleId,
      action.moderatorType,
      action.moderatorId,
      action.timestamp,
    ]
  );
}

// Create moderation rule
export async function createRule(
  userId: string,
  rule: Omit<ModerationRule, 'id' | 'userId' | 'matchCount' | 'createdAt' | 'updatedAt'>
): Promise<ModerationRule> {
  const id = uuidv4();
  const now = new Date();

  await query(
    `INSERT INTO moderation_rules
     (id, user_id, name, rule_type, pattern, action, is_active, match_count, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8, $8)`,
    [id, userId, rule.name, rule.ruleType, rule.pattern, rule.action, rule.isActive, now]
  );

  const newRule: ModerationRule = {
    id,
    userId,
    ...rule,
    matchCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  // Add to active rules if enabled
  if (rule.isActive) {
    moderationRules.push(newRule);
  }

  return newRule;
}

// Update moderation rule
export async function updateRule(
  ruleId: string,
  updates: Partial<ModerationRule>
): Promise<void> {
  const setClauses: string[] = [];
  const values: unknown[] = [];
  let paramIndex = 1;

  if (updates.name !== undefined) {
    setClauses.push(`name = $${paramIndex++}`);
    values.push(updates.name);
  }
  if (updates.ruleType !== undefined) {
    setClauses.push(`rule_type = $${paramIndex++}`);
    values.push(updates.ruleType);
  }
  if (updates.pattern !== undefined) {
    setClauses.push(`pattern = $${paramIndex++}`);
    values.push(updates.pattern);
  }
  if (updates.action !== undefined) {
    setClauses.push(`action = $${paramIndex++}`);
    values.push(updates.action);
  }
  if (updates.isActive !== undefined) {
    setClauses.push(`is_active = $${paramIndex++}`);
    values.push(updates.isActive);
  }

  setClauses.push(`updated_at = $${paramIndex++}`);
  values.push(new Date());
  values.push(ruleId);

  await query(
    `UPDATE moderation_rules SET ${setClauses.join(', ')} WHERE id = $${paramIndex}`,
    values
  );

  // Reload rules
  const index = moderationRules.findIndex((r) => r.id === ruleId);
  if (index !== -1) {
    if (updates.isActive === false) {
      moderationRules.splice(index, 1);
    } else {
      moderationRules[index] = { ...moderationRules[index], ...updates };
    }
  }
}

// Delete moderation rule
export async function deleteRule(ruleId: string): Promise<void> {
  await query('DELETE FROM moderation_rules WHERE id = $1', [ruleId]);

  const index = moderationRules.findIndex((r) => r.id === ruleId);
  if (index !== -1) {
    moderationRules.splice(index, 1);
  }
}

// Test rule against sample text
export function testRule(pattern: string, ruleType: string, sampleText: string): boolean {
  const testRule: ModerationRule = {
    id: 'test',
    userId: 'test',
    name: 'test',
    ruleType: ruleType as 'word' | 'regex' | 'ai',
    pattern,
    action: 'flag',
    isActive: true,
    matchCount: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  return checkRule(sampleText, testRule);
}

// Get moderation action history
export async function getActionHistory(
  sessionId: string,
  options: { limit?: number; offset?: number } = {}
): Promise<ModerationActionLog[]> {
  const { limit = 100, offset = 0 } = options;

  const result = await query(
    `SELECT * FROM moderation_actions
     WHERE session_id = $1
     ORDER BY timestamp DESC
     LIMIT $2 OFFSET $3`,
    [sessionId, limit, offset]
  );

  return result.rows.map((row) => ({
    id: row.id,
    sessionId: row.session_id,
    targetUserId: row.target_user_id,
    targetUsername: row.target_username,
    platform: row.platform as Platform,
    action: row.action as ModerationAction,
    reason: row.reason,
    ruleId: row.rule_id,
    moderatorType: row.moderator_type,
    moderatorId: row.moderator_id,
    timestamp: row.timestamp,
    appealStatus: row.appeal_status,
  }));
}
