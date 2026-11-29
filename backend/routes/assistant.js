const express = require('express');
const { authenticate } = require('../middleware/auth');
const { buildSystemPrompt } = require('../assistant/systemPrompt');
const { chatCompletion, isLlmConfigured, getLlmConfig, isFreeTierOnCooldown } = require('../assistant/llmClient');
const {
  getOpenAiToolsForRole,
  executeTool,
  recordAssistantAudit,
} = require('../assistant/tools');
const {
  answerGeneralWithFreeApis,
  formatToolResultsSummary,
  tryFallbackCampusAnswer,
} = require('../assistant/freeFallback');

const router = express.Router();

// Per-user sliding window rate limiter: max 20 requests per 60 seconds
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const userRequests = new Map();

function checkRateLimit(userKey) {
  const now = Date.now();
  const timestamps = (userRequests.get(userKey) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (timestamps.length >= RATE_LIMIT_MAX) {
    userRequests.set(userKey, timestamps);
    return false;
  }
  timestamps.push(now);
  userRequests.set(userKey, timestamps);
  return true;
}

function validateAndSanitizePayload(body) {
  const rawMsg = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!rawMsg || rawMsg.length < 1 || rawMsg.length > 500) {
    return { error: 'Message must be a non-empty string between 1 and 500 characters.' };
  }

  let safeHistory = [];
  if (body?.history !== undefined) {
    if (!Array.isArray(body.history)) {
      return { error: 'History must be an array.' };
    }
    // Accept max 10 items and ONLY 'user' | 'assistant' roles from client (ignore system/tool)
    safeHistory = body.history
      .filter(
        (item) =>
          item &&
          (item.role === 'user' || item.role === 'assistant') &&
          typeof item.content === 'string' &&
          item.content.trim().length > 0
      )
      .slice(-10)
      .map((item) => ({
        role: item.role,
        content: item.content.trim().slice(0, 800),
      }));
  }

  return { message: rawMsg, history: safeHistory };
}

// POST /api/assistant/chat
router.post('/chat', authenticate, async (req, res) => {
  try {
    const rateKey = `${req.user.role}:${req.user.id}`;
    if (!checkRateLimit(rateKey)) {
      return res.status(429).json({
        success: false,
        message: 'Rate limit exceeded (20 requests per minute). Please wait a moment and try again.',
      });
    }

    const validated = validateAndSanitizePayload(req.body);
    if (validated.error) {
      return res.status(400).json({ success: false, message: validated.error });
    }

    // Never trust client-supplied IDs/roles; construct ctx strictly from verified JWT user
    const ctx = {
      userId: req.user.id,
      role: req.user.role,
      profileId: req.user.id,
      department: req.user.department || '',
    };

    const firstName = req.user.name ? String(req.user.name).trim().split(/\s+/)[0] : 'there';

    if (!isLlmConfigured()) {
      recordAssistantAudit({ userId: ctx.userId, role: ctx.role, toolsUsed: [] });
      return res.json({
        success: true,
        data: {
          configured: false,
          reply: 'Assistant not configured: LLM_API_KEY is missing on the server. Using local backup or ask an administrator to configure LLM_API_KEY in backend/.env.',
          toolsUsed: [],
        },
      });
    }

    const systemPrompt = buildSystemPrompt({
      role: ctx.role,
      firstName,
      department: ctx.department,
    });

    const messages = [
      { role: 'system', content: systemPrompt },
      ...validated.history,
      { role: 'user', content: validated.message },
    ];

    const cfg = getLlmConfig();
    const roleTools = getOpenAiToolsForRole(ctx.role);
    const toolsUsed = [];
    const toolOutcomes = [];
    let navigatePath = undefined;
    let finalReply = '';

    const MAX_ROUNDS = 3;
    const MAX_CALLS_PER_TURN = 3;

    try {
      for (let round = 0; round < MAX_ROUNDS; round += 1) {
        if (cfg.isFreeTier && isFreeTierOnCooldown() && round > 0 && toolOutcomes.length > 0) {
          finalReply = formatToolResultsSummary(toolOutcomes);
          break;
        }

        const llmRes = await chatCompletion(messages, roleTools);
        if (!llmRes.configured) {
          recordAssistantAudit({ userId: ctx.userId, role: ctx.role, toolsUsed });
          return res.json({
            success: true,
            data: {
              configured: false,
              reply: 'Assistant not configured on the server.',
              toolsUsed,
            },
          });
        }

        const assistantMsg = llmRes.message;
        const toolCalls = Array.isArray(assistantMsg.tool_calls)
          ? assistantMsg.tool_calls.slice(0, MAX_CALLS_PER_TURN)
          : [];

        if (toolCalls.length === 0) {
          finalReply = typeof assistantMsg.content === 'string' ? assistantMsg.content.trim() : '';
          break;
        }

        messages.push({
          role: 'assistant',
          content: assistantMsg.content || '',
          tool_calls: toolCalls,
        });

        for (const call of toolCalls) {
          const fnName = call?.function?.name;
          const fnArgs = call?.function?.arguments;
          const toolResult = await executeTool(fnName, fnArgs, ctx);
          toolsUsed.push(fnName);
          toolOutcomes.push({ name: fnName, result: toolResult });

          if (fnName === 'request_navigation' && toolResult?.navigate) {
            navigatePath = toolResult.navigate;
          }

          messages.push({
            role: 'tool',
            tool_call_id: call.id || `${fnName}-${round}`,
            content: JSON.stringify(toolResult),
          });
        }
      }
    } catch (llmErr) {
      // Recover gracefully using already-fetched tool outputs, campus tools, or free knowledge APIs
      if (toolOutcomes.length > 0) {
        finalReply = formatToolResultsSummary(toolOutcomes);
      } else if (cfg.isFreeTier || llmErr.code === 'FREE_LIMIT') {
        const campusFallback = await tryFallbackCampusAnswer(validated.message, ctx);
        if (campusFallback?.reply) {
          finalReply = campusFallback.reply;
          toolsUsed.push(...campusFallback.toolsUsed);
          if (campusFallback.navigate) navigatePath = campusFallback.navigate;
        } else {
          finalReply = (await answerGeneralWithFreeApis(validated.message)) || '';
        }
      }

      if (!finalReply) {
        throw llmErr;
      }
    }

    if (!finalReply && toolOutcomes.length > 0) {
      finalReply = formatToolResultsSummary(toolOutcomes);
    }
    if (!finalReply) {
      finalReply = 'I checked your records, please let me know if you need specific marks, attendance, or notices.';
    }

    // Privacy-safe audit entry: never store message text or assistant reply
    recordAssistantAudit({ userId: ctx.userId, role: ctx.role, toolsUsed });

    const data = {
      reply: finalReply,
      toolsUsed,
    };
    if (navigatePath) {
      data.navigate = navigatePath;
    }

    return res.json({ success: true, data });
  } catch (err) {
    console.error('Assistant error:', err.message);
    const status = err.status === 429 ? 429 : 502;
    return res.status(status).json({
      success: false,
      message:
        status === 429
          ? 'The AI provider is temporarily rate-limited. Please try again shortly.'
          : 'The AI assistant is temporarily unavailable. Please try again in a moment.',
    });
  }
});

// Helper exported only for test resetting of rate limiter state
router._resetRateLimits = () => userRequests.clear();

module.exports = router;
