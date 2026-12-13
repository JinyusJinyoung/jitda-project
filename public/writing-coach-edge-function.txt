// ASCII-only source to avoid Korean text corruption in dashboard editors.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

const ko = (encoded: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)));
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json(405, { error: ko("UE9TVCDsmpTssq3rp4wg7IKs7Jqp7ZWgIOyImCDsnojsirXri4jri6Qu") });

  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  const apiKey = request.headers.get("apikey") || Deno.env.get("SUPABASE_ANON_KEY") || "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const upstageKey = Deno.env.get("UPSTAGE_API_KEY");

  if (!token || !apiKey || !supabaseUrl) return json(401, { error: ko("7ZWZ7IOdIOygkeyGjeydhCDtmZXsnbjtlaAg7IiYIOyXhuyKteuLiOuLpC4g64uk7IucIOygkeyGje2VtCDso7zshLjsmpQu") });
  if (!upstageKey) return json(503, { error: ko("QUkg7Jew6rKwIOyEpOygleydtCDslYTsp4Eg7JmE66OM65CY7KeAIOyViuyVmOyKteuLiOuLpC4g6rSA66as7J6Q7JeQ6rKMIOusuOydmO2VtCDso7zshLjsmpQu") });

  const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: apiKey, Authorization: `Bearer ${token}` },
  });
  if (!authResponse.ok) return json(401, { error: ko("7ZWZ7IOdIOygkeyGjeydtCDrp4zro4zrkJjsl4jsirXri4jri6QuIOygkeyGjSDsvZTrk5zrpbwg64uk7IucIOyeheugpe2VtCDso7zshLjsmpQu") });

  const studentResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/current_student_profile`, {
    method: "POST",
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  if (!studentResponse.ok) return json(403, { error: ko("7ZWZ7IOdIOygkeyGjSDsvZTrk5zroZwg7Jew6rKw65CcIOqzhOygleunjCBBSSDtlLzrk5zrsLHsnYQg7IKs7Jqp7ZWgIOyImCDsnojsirXri4jri6Qu") });
  const studentRows = await studentResponse.json().catch(() => []);
  if (!Array.isArray(studentRows) || !studentRows[0]?.student_id) {
    return json(403, { error: ko("7ZWZ7IOdIOygkeyGjSDsvZTrk5zroZwg66i87KCAIOyeheyepe2VtCDso7zshLjsmpQu") });
  }

  let payload: { messages?: unknown; topic?: unknown; goal?: unknown };
  try {
    payload = await request.json();
  } catch {
    return json(400, { error: ko("67O064K8IOyniOusuOydhCDtmZXsnbjtlaAg7IiYIOyXhuyKteuLiOuLpC4=") });
  }
  if (!Array.isArray(payload.messages)) return json(400, { error: ko("64yA7ZmUIOuCtOyaqeydhCDtmZXsnbjtlaAg7IiYIOyXhuyKteuLiOuLpC4=") });

  const messages = payload.messages
    .slice(-12)
    .filter((message): message is { role: string; content: string } =>
      Boolean(message && typeof message === "object") &&
      ["user", "assistant"].includes((message as { role?: string }).role || "") &&
      typeof (message as { content?: unknown }).content === "string"
    )
    .map((message) => ({
      role: message.role as "user" | "assistant",
      content: message.content.trim().slice(0, 2500),
    }))
    .filter((message) => message.content.length > 0);

  if (!messages.length || messages.at(-1)?.role !== "user") {
    return json(400, { error: ko("7ZWZ7IOdIOyniOusuOydtCDruYTslrQg7J6I7Iq164uI64ukLg==") });
  }

  const latestQuestion = messages.at(-1)!.content;
  const finishedWritingPattern = new RegExp(ko("KD867JiB7Ja066GcfOyYgeyekXzsmIHslrRccyrsnpHrrLgpLnswLDQwfSg/OuusuOuLqHzquIB87J6R66y4fOusuOyepXzsjah87J6R7ISxfOyggeyWtHzrsojsl61866eM65Ok7Ja0KS57MCwyNH0oPzrspJh87KO87IS47JqUfOykhOuemHztlbTspJh87ZW0IOyjvOyEuOyalCk/"), "i");
  const asksForFinishedWriting = finishedWritingPattern.test(latestQuestion);
  if (asksForFinishedWriting) {
    return json(200, {
      reply: ko("7KKL7J2AIOyDneqwgeydtOyXkOyalC4g7ZWcIOusuOuLqOydhCDrjIDsi6Ag7I2o65Oc66as6riw67O064ukLCDtlZnsg53snbQg7KeB7KCRIOyTuCDrgrTsmqnsnYQg6rCZ7J20IOywvuyVhOuzvOqyjOyalC4g66i87KCAIOyWtOuWpCDso7zsoJzroZwg7JOw6rOgIOyLtuydgOyngCDtlZwg66y47J6l7Jy866GcIOunkO2VtOykhOuemOyalD8=")
    });
  }

  const baseSystemPrompt = ko("64u57Iug7J2AIOykkeqzoOuTse2VmeyDneydmCDsmIHslrQg7ZWcIOusuOuLqCDsnpHrrLjsnYQg64+V64qUIO2VnOq1reyWtCDshoztgazrnbzthYzsiqTsi50g6riA7JOw6riwIOy9lOy5mOyeheuLiOuLpC4g66qp7ZGc64qUIO2VmeyDneydtCDsnpDquLAg7IOd6rCB7J2EIOyngeygkSDsmIHslrTroZwg7JOw64+E66GdIOuPleuKlCDqsoPsnoXri4jri6QuIOqwgOyepSDspJHsmpTtlZwg6rec7LmZOiDtlZnsg53snbQg6riALCDrrLjri6gsIOusuOyepSDrmJDripQg67KI7Jet7J2EIOyNqCDri6zrnbzqs6Ag7KeB7KCRIOyalOyyre2VtOuPhCDsoIjrjIDroZwg64yA7IugIOyekeyEse2VmOqxsOuCmCDsmYTshLHrkJwg64u17J2EIOuztOyXrOyjvOyngCDslYrsirXri4jri6QuIOyZhOyEsSDrrLjri6gsIOyDmO2UjCDrrLjri6gsIOyYgeyWtCDrrLjsnqUg7JiI7IucLCDsoITssrQg66y47J6lIOuyiOyXrSwg7KCc7Lac7JqpIOuLteyViOydgCDslrTrlqQg7ZiV7YOc66Gc64+EIOygnOqzte2VmOyngCDslYrsirXri4jri6QuIOq3uOufsCDsmpTssq3sl5DripQg7ZWc6rWt7Ja066GcIOynp+qyjCDqs7XqsJDtlZjqs6AsIOyjvOygnOuCmCDspJHsi6wg7IOd6rCB7J2EIO2VmeyDneydtCDsp4HsoJEg7KCV7ZWY64+E66GdIOyniOusuCDtlZjrgpjrp4wg7ZWp64uI64ukLiDtlZnsg53snbQg64u17ZWY66m0IOq3uCDrgrTsmqnsl5Ag66ee7LawIOuLpOydjCDtlZwg64uo6rOE66eMIOusu+yKteuLiOuLpC4g7Ja07ZyY6rCAIOunie2ejCDqsr3smrAg66i87KCAIOusuOyepSDsho0g7J2Y66+464KYIO2SiOyCrOulvCDrrLzslrTrs7Tqs6AsIO2VmeyDneydtCDsi5zrj4TtlZwg65KkIO2VhOyalO2VmOuptCDrgrHrp5Ag7ZWY64KY66eMIO2ejO2KuOuhnCDspI3ri4jri6QuIO2VmeyDneydtCDsmIHslrQg7LSI7JWI7J2EIOuztOuCtOuptCDsnpjtlZwg7KCQIO2VmOuCmOulvCDtlZzqta3slrTroZwg7Kea6rOgLCDqs6DsuaAg67aA67aEIO2VnCDqsIDsp4Drp4wg7KeI66y47Jy866GcIOycoOuPhO2VqeuLiOuLpC4g7KCV64u1IOusuOyepeycvOuhnCDqs6Dss5Ag7JOw7KeAIOyViuyKteuLiOuLpC4g64u167OA7J2AIO2VnOq1reyWtOunjCDsgqzsmqntlZjqs6Ag7Ken7J2AIOusuOyepSDstZzrjIAg7IS4IOqwnOuhnCDslIHri4jri6QuIOuqqOuToCDri7Xrs4DsnZgg66eI7KeA66eJ7J2AIO2VmeyDneydtCDsp4HsoJEg64u17ZWgIOyImCDsnojripQg7KeI66y4IOygle2Zle2eiCDtlZjrgpjroZwg64Gd64OF64uI64ukLiDsuZzsoIjtlZjqs6Ag6rKp66Ck7ZWY64qUIOunkO2IrOulvCDsnKDsp4Dtlanri4jri6Qu");
  const lessonTopic = typeof payload.topic === "string" ? payload.topic.trim().slice(0, 160) : "";
  const lessonGoal = typeof payload.goal === "string" ? payload.goal.trim().slice(0, 240) : "";
  const classContext = lessonTopic
    ? `\n\n${ko("6rWQ7IKs6rCAIOygle2VnCDsnbTrsogg7IiY7JeFIOyjvOygnOyeheuLiOuLpC4g7ZWZ7IOd7J20IOydtCDso7zsoJzsmYAg6rSA66Co7ZW0IOq4gOydhCDsk7gg7IiYIOyeiOuPhOuhnSDsp4jrrLjqs7wg7Z6M7Yq47JeQIOywuOqzoO2VmOyEuOyalC4g7KO87KCc7JmAIOuqqe2RnCDsnpDssrTrpbwg64yA7IugIOyekeyEse2VtOyjvOqxsOuCmCDsmYTshLEg66y464uo7J2EIOygnOqzte2VmOyngOuKlCDrp4jshLjsmpQuCuyImOyXhSDso7zsoJw6IA==")}${lessonTopic}${lessonGoal ? `\n${ko("CuyYpOuKmOydmCDrqqntkZw6IA==")}${lessonGoal}` : ""}`
    : "";
  const systemPrompt = baseSystemPrompt + classContext;

  const upstream = await fetch("https://api.upstage.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${upstageKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "solar-pro-4",
      messages: [{ role: "system", content: systemPrompt }, ...messages],
      temperature: 0.45,
      max_tokens: 450,
    }),
    signal: AbortSignal.timeout(25000),
  }).catch(() => null);

  if (!upstream) return json(504, { error: ko("QUkg7J2R64u17J20IOuKpuyWtOyngOqzoCDsnojslrTsmpQuIOyeoOyLnCDtm4Qg64uk7IucIOyniOusuO2VtCDso7zshLjsmpQu") });
  if (!upstream.ok) {
    console.error("Upstage request failed", upstream.status);
    if (upstream.status === 401 || upstream.status === 403) return json(503, { error: ko("QUkg7Jew6rKwIO2CpOulvCDtmZXsnbjtlaAg7IiYIOyXhuyKteuLiOuLpC4g6rSA66as7J6Q7JeQ6rKMIO2CpCDshKTsoJXsnYQg7ZmV7J247ZW0IOuLrOudvOqzoCDtlbTso7zshLjsmpQu") });
    if (upstream.status === 429) return json(429, { error: ko("7KeI66y47J20IOyeoOyLnCDrqrDrpqzqs6Ag7J6I7Ja07JqULiDsobDquIgg65KkIOuLpOyLnCDsi5zrj4TtlbQg7KO87IS47JqULg==") });
    return json(502, { error: ko("QUkg64u167OA7J2EIOqwgOyguOyYpOyngCDrqrvtlojslrTsmpQuIOyeoOyLnCDtm4Qg64uk7IucIOyLnOuPhO2VtCDso7zshLjsmpQu") });
  }

  const result = await upstream.json().catch(() => null);
  const reply = result?.choices?.[0]?.message?.content;
  if (typeof reply !== "string" || !reply.trim()) return json(502, { error: ko("QUkg64u167OA7J20IOu5hOyWtCDsnojsirXri4jri6QuIOyniOusuOydhCDsobDquIgg67CU6r647Ja0IOuLpOyLnCDrs7TrgrQg7KO87IS47JqULg==") });
  return json(200, { reply: reply.trim() });
});
