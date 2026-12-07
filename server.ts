import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') });
  });

  app.post('/api/analytics/analyze', async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(400).json({
          error: 'مفتاح Gemini API غير مضبوط في إعدادات الخادم (Secrets). يرجى إضافته في لوحة الإعدادات الخاصة بالمشروع.',
        });
      }

      const { branchLabel, currency, productsSummary, salesSummary, debtsSummary, reportFocus } = req.body ?? {};

      const systemInstruction = `أنت محلل مالي ومخزني خبير لمتجر وتجارة جملة وتجزئة للمنتجات البلاستيكية ومستلزمات المطاعم والتغليف (بلاستيك بن سعيد - فروع إب أبلان والقاعدة).
مهمتك تحليل البيانات الفعلية المرسلة وإصدار توصيات عملية ومباشرة باللغة العربية الواضحة وبأرقام دقيقة مبنية فقط على البيانات المرسلة.
احرص على:
- الدقة في الأرقام والعملة (${currency || 'ر.ي'}).
- تقديم اقتراحات تجارية واقعية تناسب السوق اليمني (عروض كراتين، ربطات، خصم سداد فوري، تذكير ودي).
- لا تخترع أصنافاً أو عملاء غير موجودين في البيانات.`;

      const prompt = `حلل بيانات الفرع/النطاق التالي: ${branchLabel || 'جميع الفروع'}
التركيز المطلوب: ${reportFocus || 'تقرير شامل (إعادة الطلب + تنشيط الراكد + أولويات تحصيل الديون)'}

بيانات المخزون وسرعة السحب:
${JSON.stringify(productsSummary ?? [], null, 2)}

ملخص المبيعات الأخيرة:
${JSON.stringify(salesSummary ?? {}, null, 2)}

ملخص ديون العملاء:
${JSON.stringify(debtsSummary ?? [], null, 2)}

أخرج التحليل بصيغة JSON منظمة تحتوي على ملخص تنفيذي قصير و3 قوائم عملية: توصيات إعادة الطلب، تنشيط الأصناف الراكدة، وأولويات تحصيل الديون.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: {
                type: Type.STRING,
                description: 'ملخص تنفيذي مركز من 2 إلى 3 جمل حول وضع المخزون والسيولة والديون.',
              },
              reorderRecommendations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    productId: { type: Type.STRING },
                    productName: { type: Type.STRING },
                    branchName: { type: Type.STRING },
                    currentStock: { type: Type.NUMBER },
                    minStock: { type: Type.NUMBER },
                    dailyVelocity: { type: Type.STRING },
                    suggestedOrderQty: { type: Type.NUMBER },
                    urgency: { type: Type.STRING, description: 'عاجل أو قريباً أو متابعة' },
                    reason: { type: Type.STRING },
                  },
                },
              },
              slowMovingActivation: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    productId: { type: Type.STRING },
                    productName: { type: Type.STRING },
                    branchName: { type: Type.STRING },
                    currentStock: { type: Type.NUMBER },
                    daysSinceLastSale: { type: Type.NUMBER },
                    tiedCapital: { type: Type.NUMBER },
                    suggestedOffer: { type: Type.STRING },
                    actionNote: { type: Type.STRING },
                  },
                },
              },
              debtCollectionPriority: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    partyId: { type: Type.STRING },
                    partyName: { type: Type.STRING },
                    branchName: { type: Type.STRING },
                    phone: { type: Type.STRING },
                    balance: { type: Type.NUMBER },
                    daysOverdue: { type: Type.NUMBER },
                    priorityLevel: { type: Type.STRING, description: 'أولوية قصوى أو متابعة قريبة أو مجدول' },
                    collectionAdvice: { type: Type.STRING },
                    whatsappMessage: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (error: unknown) {
      const err = error as { status?: number; message?: string };
      console.error('Gemini analytics error:', err);
      const status = err?.status && err.status >= 400 && err.status < 600 ? err.status : 500;
      res.status(status).json({
        error: err?.message || 'حدث خطأ أثناء الاتصال بمحرك التحليل الذكي.',
      });
    }
  });

  app.post('/api/analytics/classify-accounts', async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(400).json({
          error: 'مفتاح Gemini API غير مضبوط في إعدادات الخادم (Secrets).',
        });
      }

      const { accounts } = req.body as {
        accounts?: Array<{
          sourceId: string;
          name: string;
          parentName?: string;
          groupName?: string;
          balance?: number;
          currency?: string;
        }>;
      };

      if (!Array.isArray(accounts) || accounts.length === 0) {
        return res.json({ classifications: [] });
      }

      const batchSlice = accounts.slice(0, 100);
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `صنّف الحسابات التجارية التالية لمتجر ومستودع بلاستيك وتغليف في اليمن (بلاستيك بن سعيد) إلى إحدى الفئات:
- customer (عميل يشتري بضاعة: أشخاص، بقالات، مطاعم، محلات)
- supplier (مورد بضاعة أو مصنع أو شركة شحن/توريد)
- expense (مصروفات تشغيلية أو بنود نثريات/رسوم/أجور)
- cashbox (صندوق نقدي أو بنك أو صراف أو حساب مالك)
- unknown (إذا كان اسماً غامضاً تماماً لا يمكن الجزم به)

الحسابات:
${JSON.stringify(batchSlice, null, 2)}`,
        config: {
          systemInstruction:
            'أنت محاسب خبير في السوق اليمني. أرجع JSON دقيق يحتوي على تصنيف كل حساب مع نسبة الثقة من 0 إلى 1.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              classifications: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    sourceId: { type: Type.STRING },
                    track: {
                      type: Type.STRING,
                      description: 'One of: customer, supplier, expense, cashbox, unknown',
                    },
                    confidence: { type: Type.NUMBER },
                    reason: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (error: unknown) {
      const err = error as { status?: number; message?: string };
      console.error('Gemini batch account classify error:', err);
      const status = err?.status && err.status >= 400 && err.status < 600 ? err.status : 500;
      res.status(status).json({
        error: err?.message || 'تعذر تصنيف الحسابات عبر الذكاء الاصطناعي.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
