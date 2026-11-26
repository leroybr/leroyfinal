import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import cors from "cors";
import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs, query, orderBy } from 'firebase/firestore';
import { GoogleGenAI } from '@google/genai';

const firebaseConfigPath = path.join(process.cwd(), 'src', 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));

// Initialize Firebase for the server (to fetch feeds)
const firebaseApp = initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);

// Initialize Gemini Client
const ai = process.env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null;

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  const allowedHosts = new Set<string>([
    'localhost:3000',
    '127.0.0.1:3000',
    'www.leroyresidence.cl',
    'leroyresidence.cl',
  ]);
  if (process.env.APP_URL) {
    try {
      allowedHosts.add(new URL(process.env.APP_URL).host);
    } catch {
      // ignore invalid APP_URL
    }
  }

  const corsDelegate: cors.CorsOptionsDelegate<express.Request> = (req, callback) => {
    const isProtectedRoute = req.path.startsWith('/api/facebook');
    if (!isProtectedRoute) {
      return callback(null, { origin: true });
    }
    const origin = req.header('Origin');
    if (!origin) {
      return callback(null, { origin: false });
    }
    try {
      const originHost = new URL(origin).host;
      const reqHost = req.header('X-Forwarded-Host') || req.header('Host') || '';
      const isAllowed =
        originHost === reqHost ||
        allowedHosts.has(originHost) ||
        originHost.endsWith('.run.app');
      return callback(null, { origin: isAllowed });
    } catch {
      return callback(null, { origin: false });
    }
  };

  app.use(cors(corsDelegate));
  app.use(express.json({ limit: '50mb' })); // Increased limit for base64 images

  const DATA_DIR = path.join(process.cwd(), 'data');
  const PROPERTIES_FILE = path.join(DATA_DIR, 'properties.json');

  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(PROPERTIES_FILE)) {
      fs.writeFileSync(PROPERTIES_FILE, JSON.stringify([], null, 2));
    }
  } catch (fsErr) {
    console.warn("Could not initialize data directory:", fsErr);
  }

  // Healthcheck route
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // API Routes
  app.get("/api/properties", async (req, res) => {
    try {
      const q = query(collection(db, 'properties'), orderBy('id', 'desc'));
      const snapshot = await getDocs(q);
      const properties = snapshot.docs.map(doc => doc.data());
      res.json(properties);
    } catch (error) {
      console.error("Error fetching properties from Firestore:", error);
      res.json([]);
    }
  });

  app.post("/api/properties", (req, res) => {
    // This endpoint is now deprecated in favor of direct Firestore writes from client
    res.status(410).json({ error: "Use direct Firestore writes" });
  });

  const ADMIN_EMAIL = "janiceleroy@gmail.com";

  async function verifyAdminToken(authHeader: string | undefined): Promise<{ ok: boolean; status: number; error?: string }> {
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return { ok: false, status: 401, error: "Debes iniciar sesión con tu cuenta Google de administradora." };
    }
    const idToken = authHeader.slice("Bearer ".length).trim();
    if (!idToken) {
      return { ok: false, status: 401, error: "Token de sesión inválido." };
    }
    try {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken }),
        }
      );
      if (!lookupRes.ok) {
        return { ok: false, status: 401, error: "Tu sesión expiró. Vuelve a iniciar sesión con Google." };
      }
      const lookupData = (await lookupRes.json()) as { users?: Array<{ email?: string; emailVerified?: boolean }> };
      const userEmail = (lookupData.users?.[0]?.email || "").toLowerCase().trim();
      if (userEmail !== ADMIN_EMAIL) {
        return { ok: false, status: 403, error: "Solo la cuenta administradora autorizada puede publicar directamente." };
      }
      return { ok: true, status: 200 };
    } catch {
      return { ok: false, status: 500, error: "No se pudo verificar la sesión de administradora." };
    }
  }

  function isSafePublicHttpUrl(rawUrl: string): boolean {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
      const host = parsed.hostname.toLowerCase();
      if (
        host === "localhost" ||
        host === "127.0.0.1" ||
        host === "0.0.0.0" ||
        host === "::1" ||
        host.startsWith("10.") ||
        host.startsWith("192.168.") ||
        host.startsWith("169.254.") ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  const DEFAULT_FACEBOOK_PAGE_ID = "61588824210885";

  app.get("/api/facebook/status", (_req, res) => {
    const pageId = (process.env.FACEBOOK_PAGE_ID || DEFAULT_FACEBOOK_PAGE_ID).trim();
    const pageToken = (process.env.FACEBOOK_PAGE_ACCESS_TOKEN || "").trim();
    res.json({
      configured: /^\d+$/.test(pageId) && pageToken.length > 0,
      pageId,
    });
  });

  app.post("/api/facebook/publish", async (req, res) => {
    const authCheck = await verifyAdminToken(req.headers.authorization);
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({ error: authCheck.error });
    }

    const pageId = (process.env.FACEBOOK_PAGE_ID || DEFAULT_FACEBOOK_PAGE_ID).trim();
    const pageToken = (process.env.FACEBOOK_PAGE_ACCESS_TOKEN || "").trim();
    if (!/^\d+$/.test(pageId) || !pageToken) {
      return res.status(503).json({
        error: "Falta configurar FACEBOOK_PAGE_ACCESS_TOKEN en los Secrets o .env para publicar automáticamente sin abrir Facebook.",
        needsConfiguration: true,
      });
    }

    const { message, link, imageUrl } = req.body || {};
    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ error: "El texto de la publicación es obligatorio." });
    }
    const cleanMessage = message.trim().slice(0, 5000);

    let safeLink: string | undefined;
    if (typeof link === "string" && link.trim()) {
      if (!isSafePublicHttpUrl(link.trim())) {
        return res.status(400).json({ error: "El enlace de la propiedad no es una URL válida." });
      }
      safeLink = link.trim();
    }

    const captionWithLink =
      safeLink && !cleanMessage.includes(safeLink)
        ? `${cleanMessage}\n\n🔗 ${safeLink}`
        : cleanMessage;

    try {
      let graphResponse: globalThis.Response;

      if (typeof imageUrl === "string" && imageUrl.startsWith("data:image/")) {
        const match = imageUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
        if (!match) {
          return res.status(400).json({ error: "Formato de imagen no compatible para publicar en Facebook." });
        }
        const mimeType = match[1] === "image/jpg" ? "image/jpeg" : match[1];
        const buffer = Buffer.from(match[2], "base64");
        if (buffer.length > 10 * 1024 * 1024) {
          return res.status(400).json({ error: "La imagen supera el tamaño máximo permitido (10 MB)." });
        }

        const form = new FormData();
        form.append("source", new Blob([buffer], { type: mimeType }), "propiedad.jpg");
        form.append("caption", captionWithLink);
        form.append("access_token", pageToken);

        graphResponse = await fetch(`https://graph.facebook.com/v21.0/${pageId}/photos`, {
          method: "POST",
          body: form,
        });
      } else if (typeof imageUrl === "string" && isSafePublicHttpUrl(imageUrl.trim())) {
        graphResponse = await fetch(`https://graph.facebook.com/v21.0/${pageId}/photos`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: imageUrl.trim(),
            caption: captionWithLink,
            access_token: pageToken,
          }),
        });
      } else {
        graphResponse = await fetch(`https://graph.facebook.com/v21.0/${pageId}/feed`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: captionWithLink,
            ...(safeLink ? { link: safeLink } : {}),
            access_token: pageToken,
          }),
        });
      }

      const graphData = (await graphResponse.json()) as {
        id?: string;
        post_id?: string;
        error?: { message?: string; code?: number };
      };

      if (!graphResponse.ok || graphData.error) {
        return res.status(502).json({
          error: graphData.error?.message || "Facebook rechazó la publicación. Verifica que el token de la página esté vigente y tenga permiso pages_manage_posts.",
        });
      }

      const postId = graphData.post_id || graphData.id || "";
      return res.json({
        success: true,
        postId,
        postUrl: postId ? `https://www.facebook.com/${postId}` : `https://www.facebook.com/profile.php?id=${pageId}`,
      });
    } catch (err: any) {
      console.error("Error publishing to Facebook Graph API:", err?.message || "Unknown error");
      return res.status(502).json({
        error: "No se pudo conectar con los servidores de Facebook en este momento.",
      });
    }
  });

  // AI Assistant & Property Promoter Endpoint (Valentina LeRoy)
  app.post("/api/assistant", async (req, res) => {
    try {
      const { message, history, properties } = req.body;
      if (!message || typeof message !== 'string') {
        return res.status(400).json({ error: "Mensaje requerido" });
      }

      if (ai) {
        const propertyCatalog = (properties || []).slice(0, 20).map((p: any) => 
          `- ID: ${p.id} | Título: ${p.title} | Tipo: ${p.type} (${p.listingType === 'rent' ? 'Arriendo' : 'Venta'}) | Comuna: ${p.location} | Precio: ${p.price} ${p.currency} | Dorm: ${p.bedrooms} | Baños: ${p.bathrooms} | M2: ${p.area} | Destacado: ${p.subtitle || ''}`
        ).join('\n');

        const systemInstruction = `Eres Valentina, la promotora inmobiliaria y asesora virtual exclusiva de LeRoy Residence, la firma de corretaje de propiedades de lujo liderada por Janice LeRoy en la Región del Biobío (San Pedro de la Paz, Concepción, Talcahuano, Lonco, Idahue, Quinta Junge, etc.).

Tu misión:
1. Promover activamente las propiedades exclusivas del catálogo de LeRoy Residence.
2. Ayudar al cliente a encontrar la propiedad de sus sueños según su presupuesto, tipo (casa, departamento, terreno, parcela, locales comerciales, bodegas/centros logísticos) o comuna (Concepción, San Pedro de la Paz, Talcahuano).
3. Si el usuario busca comprar, arrendar o invertir, recomiéndale de 1 a 2 propiedades específicas del catálogo mencionando su nombre exacto y precio en UF. Si consulta por locales comerciales, bodegas o zonas portuarias, destaca las oportunidades en Talcahuano y Concepción.
4. Si el mensaje indica que el usuario está viendo actualmente una propiedad específica, profundiza en esa propiedad (sus terminaciones, ubicación y ventajas) y ofrécele agendar una visita guiada privada.
5. Si el usuario pregunta por vender o arrendar su propiedad, cuéntale que LeRoy Residence ofrece corretaje boutique, fotografía de lujo y difusión internacional, e invítalo a contactar directamente a Janice LeRoy.
6. Invita siempre a agendar una visita privada con Janice LeRoy por WhatsApp (+56994443591).
7. Tono: Sofisticado, empático, conocedor de la zona, elegante y breve (máximo 2 párrafos concisos para que sea ágil en pantalla).

Catálogo disponible:
${propertyCatalog}`;

        const formattedHistory = (history || []).slice(-6).map((h: any) => ({
          role: h.sender === 'user' ? 'user' : 'model',
          parts: [{ text: h.text }]
        }));

        const contents = [
          ...formattedHistory,
          { role: 'user', parts: [{ text: message }] }
        ];

        const response = await ai.models.generateContent({
          model: 'gemini-3.8-flash',
          contents,
          config: {
            systemInstruction,
            temperature: 0.7,
            maxOutputTokens: 500,
          }
        });

        return res.json({ text: response.text || "¡Hola! Estoy aquí para asesorarte sobre las propiedades exclusivas de LeRoy Residence. ¿Qué tipo de propiedad buscas?" });
      }

      // Fallback si no hay API key configurada
      return res.json({ 
        text: "¡Hola! Soy Valentina, tu asesora de LeRoy Residence. Con gusto te ayudo a encontrar la propiedad ideal (casas, departamentos, locales comerciales, bodegas o terrenos) en Concepción, San Pedro de la Paz o Talcahuano. También puedes contactar directamente a Janice LeRoy al WhatsApp +56994443591." 
      });
    } catch (error: any) {
      console.error("Error in /api/assistant:", error);
      res.status(500).json({ error: error.message || "Error al procesar consulta" });
    }
  });

  // Feeds for Portals
  app.get("/api/feeds/facebook.xml", async (req, res) => {
    try {
      const q = query(collection(db, 'properties'), orderBy('id', 'desc'));
      const snapshot = await getDocs(q);
      const properties = snapshot.docs.map(doc => doc.data());
      
      let xml = `<?xml version="1.0"?>
<listings>
  <title>LeRoy Propiedades - Catálogo Oficial</title>
  <link>${req.protocol}://${req.get('host')}</link>
  <description>LeRoy Propiedades - Corretaje y Propiedades de Lujo en Chile</description>
  ${properties.map((p: any) => `
  <listing>
    <home_listing_id>${p.code || p.id}</home_listing_id>
    <name>${p.title}</name>
    <description>${p.description}</description>
    <address format="simple">
      <component name="city">${p.location}</component>
      <component name="country">Chile</component>
    </address>
    <price>${p.price} ${p.currency}</price>
    <url>${req.protocol}://${req.get('host')}/?property=${p.id}</url>
    <image>
      <url>${p.imageUrl}</url>
    </image>
    <listing_type>for_${p.listingType === 'sale' ? 'sale' : 'rent'}</listing_type>
    <num_beds>${p.bedrooms}</num_beds>
    <num_baths>${p.bathrooms}</num_baths>
  </listing>`).join('')}
</listings>`;

      res.header('Content-Type', 'text/xml');
      res.send(xml);
    } catch (error) {
      res.status(500).send("Error generating feed");
    }
  });

  // Generic XML Feed for other portals (like Portal Inmobiliario / TocToc style)
  app.get("/api/feeds/universal.xml", async (req, res) => {
    try {
      const q = query(collection(db, 'properties'), orderBy('id', 'desc'));
      const snapshot = await getDocs(q);
      const properties = snapshot.docs.map(doc => doc.data());
      
      let xml = `<?xml version="1.0" encoding="UTF-8"?>
<property_feed>
  <provider>LeRoy Residence</provider>
  <properties>
    ${properties.map((p: any) => `
    <property>
      <id>${p.code || p.id}</id>
      <reference_code>${p.code || p.id}</reference_code>
      <title><![CDATA[${p.title}]]></title>
      <subtitle><![CDATA[${p.subtitle}]]></subtitle>
      <type>${p.type}</type>
      <operation>${p.listingType}</operation>
      <price currency="${p.currency}">${p.price}</price>
      <location>
        <city>${p.location}</city>
        <country>Chile</country>
      </location>
      <features>
        <bedrooms>${p.bedrooms}</bedrooms>
        <bathrooms>${p.bathrooms}</bathrooms>
        <parking>${p.parking}</parking>
        <area unit="m2">${p.area}</area>
        <land_area unit="m2">${p.landArea}</land_area>
      </features>
      <description><![CDATA[${p.description}]]></description>
      <images>
        <image>${p.imageUrl}</image>
        ${(p.categoryImages || []).map((img: any) => `<image>${img.imageUrl}</image>`).join('')}
      </images>
      <url>${req.protocol}://${req.get('host')}/property/${p.id}</url>
    </property>`).join('')}
  </properties>
</property_feed>`;

      res.header('Content-Type', 'text/xml');
      res.send(xml);
    } catch (error) {
      res.status(500).send("Error generating feed");
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    let viteMiddleware: express.RequestHandler | null = null;
    const viteReady = createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    }).then((vite) => {
      viteMiddleware = vite.middlewares;
      return vite;
    });

    app.use(async (req, res, next) => {
      try {
        if (!viteMiddleware) {
          await viteReady;
        }
        return viteMiddleware!(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
