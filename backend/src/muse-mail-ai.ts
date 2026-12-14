// === CUSTOM: Multi-Email Thread AI Customer Analysis Engine ===
import { callAiModelResilient, extractJsonObject } from "./ai-model-runtime.js";
import { getStore } from "./store.js";
import type { AiModelConfig, MuseMailMessage, MuseMailThread, MuseThreadAiAnalysis } from "./types.js";

function pickEnabledAiConfig(teamId: string): AiModelConfig | null {
  const store = getStore();
  const candidates = store.aiModelConfigs.filter(
    (item) => item.enabled && item.apiKey && item.baseUrl && item.model && (!teamId || item.teamId === teamId || item.teamId === "all")
  );
  if (!candidates.length) return null;
  return candidates.find((c) => c.useScoring) || candidates.find((c) => c.useEmailDraft) || candidates[0];
}

function directionTag(dir: MuseMailMessage["direction"]): string {
  switch (dir) {
    case "inbound":
      return "客户来信";
    case "outbound_muse":
      return "Muse自动回复";
    case "outbound_human":
      return "业务员人工回复";
    case "draft_muse":
      return "Muse待审草稿";
    default:
      return dir;
  }
}

function buildHeuristicAnalysis(thread: MuseMailThread, messages: MuseMailMessage[]): MuseThreadAiAnalysis {
  const allInbound = messages.filter((m) => m.direction === "inbound");
  const allMuse = messages.filter((m) => m.direction === "outbound_muse");
  const fullText = messages.map((m) => `${m.subject}\n${m.bodyText}`).join("\n").toLowerCase();

  const hasPriceSignal = /price|quote|quotation|fob|cif|ddp|usd|discount|target price|报价|单价|折扣|便宜|moq/.test(fullText);
  const hasSampleSignal = /sample|trial|test|spool|样品|试样|寄样/.test(fullText);
  const hasOrderSignal = /order|po\b|proforma|pi\b|invoice|payment|deposit|lead time|下单|合同|付款|交期/.test(fullText);
  const hasRiskSignal = /complaint|damaged|broken|refund|delay|too expensive|competitor|cheaper|投诉|太贵|破损|退款|竞争对手/.test(fullText);

  let intentGrade: "A" | "B" | "C" = "C";
  let stage = "初次询盘";
  if (hasOrderSignal || (hasPriceSignal && allInbound.length >= 2)) {
    intentGrade = "A";
    stage = hasOrderSignal ? "逼单 / 确认订单" : "多轮比价 / 方案洽谈";
  } else if (hasSampleSignal || hasPriceSignal || allInbound.length >= 2) {
    intentGrade = "B";
    stage = hasSampleSignal ? "样品评估" : "需求沟通";
  }

  const customerNeeds: string[] = [];
  if (hasPriceSignal) customerNeeds.push("客户关注报价方案、阶梯价或贸易条款（FOB/CIF/DDP）");
  if (hasSampleSignal) customerNeeds.push("客户有打样/试样需求，需核对免费样品与运费政策");
  if (hasOrderSignal) customerNeeds.push("客户已问及正式 PI、交期或付款方式，具备成交信号");
  if (!customerNeeds.length) customerNeeds.push(`已往来 ${messages.length} 封邮件，建议阅读最新一封确认具体产品型号与采购量`);

  const museCommitments: string[] = [];
  for (const m of allMuse.slice(-3)) {
    const snippet = (m.bodyText || m.subject || "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (snippet) {
      museCommitments.push(`${m.museRuleName ? `[规则: ${m.museRuleName}] ` : ""}${snippet}${snippet.length >= 120 ? "..." : ""}`);
    }
  }
  if (!museCommitments.length) museCommitments.push("Muse 尚未发出自动回复或未记录承诺内容");

  const risksAndBlockers: string[] = [];
  if (hasRiskSignal) risksAndBlockers.push("邮件中出现价格异议、竞品对比或售后风险关键词，建议人工介入核实");
  if (allMuse.length >= 3 && thread.humanReplyCount === 0) {
    risksAndBlockers.push(`Muse 已连续自动回复 ${allMuse.length} 次且尚无业务员介入，存在口径僵化风险`);
  }

  const suggestTakeover = intentGrade === "A" || hasRiskSignal || allMuse.length >= 3;
  const suggestTakeoverReason = hasRiskSignal
    ? "检测到压价/异议或售后风险，建议立刻人工接管"
    : intentGrade === "A"
      ? "客户已进入高意向报价/下单阶段，建议业务员人工接管并用快速报价台出正式方案"
      : allMuse.length >= 3
        ? "多轮自动回复已达 3 次，建议业务员介入推进成交"
        : "";

  const nextActions: string[] = [];
  if (suggestTakeover) nextActions.push("点击「一键人工接管」暂停 Muse 自动回复，由业务员亲自跟进");
  if (hasPriceSignal || hasSampleSignal) nextActions.push("前往「快速报价台」核算含运费落地价并生成正式报价单 / PI");
  nextActions.push("核对右侧 Muse 已承诺事项，确保人工回复与此前口径一致");

  return {
    intentGrade,
    stage,
    summary: `${thread.company || thread.customerEmail} 共往来 ${messages.length} 封邮件（客户 ${allInbound.length} 封 / Muse 自动回 ${allMuse.length} 封），当前处于「${stage}」。`,
    customerNeeds,
    museCommitments,
    risksAndBlockers,
    nextActions,
    suggestTakeover,
    suggestTakeoverReason,
    analyzedMessageCount: messages.length,
    modelName: "heuristic-fallback",
    updatedAt: new Date().toISOString()
  };
}

function asStringList(value: unknown, max = 6): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .slice(0, max);
}

export async function analyzeMuseMailThread(
  thread: MuseMailThread,
  messages: MuseMailMessage[]
): Promise<MuseThreadAiAnalysis> {
  const fallback = buildHeuristicAnalysis(thread, messages);
  if (!messages.length) return fallback;

  const aiConfig = pickEnabledAiConfig(thread.teamId);
  if (!aiConfig) return fallback;

  const recentMessages = messages.slice(-16);
  const transcript = recentMessages
    .map((msg, idx) => {
      const ruleInfo = msg.museRuleName ? ` | 命中规则: ${msg.museRuleName}` : "";
      const decisionInfo = msg.museDecision ? ` | 规则备注: ${msg.museDecision}` : "";
      const cleanBody = (msg.bodyText || "").replace(/\r\n/g, "\n").trim().slice(0, 1200);
      return [
        `--- 第 ${idx + 1} 封 [${directionTag(msg.direction)}] (${msg.sentAt})${ruleInfo}${decisionInfo} ---`,
        `发件人: ${msg.fromName ? `${msg.fromName} <${msg.fromEmail}>` : msg.fromEmail}`,
        `主题: ${msg.subject}`,
        `正文:\n${cleanBody || "(空正文)"}`
      ].join("\n");
    })
    .join("\n\n");

  const prompt = `你是一位资深外贸销售总监与客户洞察专家。
请通读以下同一个客户（${thread.company || thread.customerEmail}，邮箱: ${thread.customerEmail}，接待邮箱: ${thread.mailbox}）从第 1 封到最新一封的全部往来邮件。
其中既有客户来信，也有自动回复系统 Muse 发出的邮件。

请严格只输出一个合法 JSON 对象（不要 markdown 代码块，不要多余解释），字段如下：
{
  "intentGrade": "A" | "B" | "C",
  "stage": "简短阶段名，如：初次询盘 / 需求确认 / 样品评估 / 多轮比价 / 逼单成交 / 售后处理",
  "summary": "60~120字中文总结，概括客户是谁、目前聊到哪一步、最关键的变化",
  "customerNeeds": ["提炼客户关心的具体产品/型号/颜色/数量/目标价/贸易条款/认证/交期，最多5条"],
  "museCommitments": ["逐条列出 Muse 自动回复中已经向客户报过的价格、承诺过的样板/折扣/交期/条款，方便业务员接手时不冲突；若无则写['暂无实质报价或承诺']"],
  "risksAndBlockers": ["指出客户的顾虑、压价点、竞品对比或 Muse 回复中的潜在问题，最多4条"],
  "nextActions": ["给出业务员下一步具体可执行的推进建议，最多3条"],
  "suggestTakeover": true 或 false（当客户进入实质报价/谈价/大单/投诉或已多轮往来需要人工推进时为 true）,
  "suggestTakeoverReason": "若 suggestTakeover 为 true，用一句话说明为什么现在该人工接管；否则空字符串"
}

往来邮件记录：
${transcript}`;

  try {
    const res = await callAiModelResilient(aiConfig, prompt, 14_000, 45_000, 1400);
    const parsed = extractJsonObject(res.content) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object") return fallback;

    const rawGrade = String(parsed.intentGrade || "").trim().toUpperCase();
    const intentGrade: "A" | "B" | "C" = rawGrade === "A" || rawGrade === "B" || rawGrade === "C" ? rawGrade : fallback.intentGrade;
    const stage = String(parsed.stage || "").trim() || fallback.stage;
    const summary = String(parsed.summary || "").trim() || fallback.summary;
    const customerNeeds = asStringList(parsed.customerNeeds, 6);
    const museCommitments = asStringList(parsed.museCommitments, 6);
    const risksAndBlockers = asStringList(parsed.risksAndBlockers, 5);
    const nextActions = asStringList(parsed.nextActions, 4);
    const suggestTakeover = typeof parsed.suggestTakeover === "boolean" ? parsed.suggestTakeover : fallback.suggestTakeover;
    const suggestTakeoverReason = String(parsed.suggestTakeoverReason || "").trim();

    return {
      intentGrade,
      stage,
      summary,
      customerNeeds: customerNeeds.length ? customerNeeds : fallback.customerNeeds,
      museCommitments: museCommitments.length ? museCommitments : fallback.museCommitments,
      risksAndBlockers,
      nextActions: nextActions.length ? nextActions : fallback.nextActions,
      suggestTakeover,
      suggestTakeoverReason: suggestTakeover ? suggestTakeoverReason || fallback.suggestTakeoverReason : "",
      analyzedMessageCount: messages.length,
      modelName: res.model || aiConfig.model,
      updatedAt: new Date().toISOString()
    };
  } catch {
    return fallback;
  }
}
