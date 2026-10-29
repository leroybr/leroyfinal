import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import cors from "cors";
import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs, query, orderBy } from 'firebase/firestore';
import { GoogleGenAI } from '@google/genai';
import firebaseConfig from './src/firebase-applet-config.json';

// Initialize Firebase for the server (to fetch feeds)
const firebaseApp = initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);

// Initialize Gemini Client
const ai = process.env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null;

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: '50mb' })); // Increased limit for base64 images

  const DATA_DIR = path.join(process.cwd(), 'data');
  const PROPERTIES_FILE = path.join(DATA_DIR, 'properties.json');

  // Ensure data directory exists
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR);
  }

  // Initial properties if file doesn't exist
  if (!fs.existsSync(PROPERTIES_FILE)) {
    fs.writeFileSync(PROPERTIES_FILE, JSON.stringify([], null, 2));
  }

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

        const systemInstruction = `Eres Valentina, la promotora inmobiliaria y asesora virtual exclusiva de LeRoy Residence, la firma de corretaje de propiedades de lujo liderada por Janice LeRoy en la Región del Biobío (San Pedro de la Paz, Concepción, Lonco, Idahue, Quinta Junge, etc.).

Tu misión:
1. Promover activamente las propiedades exclusivas del catálogo de LeRoy Residence.
2. Ayudar al cliente a encontrar la propiedad de sus sueños según su presupuesto, tipo (casa, departamento, terreno) o comuna.
3. Si el usuario busca comprar, arrendar o invertir, recomiéndale de 1 a 2 propiedades específicas del catálogo mencionando su nombre exacto y precio en UF.
4. Si el usuario pregunta por vender su propiedad, cuéntale que LeRoy Residence ofrece corretaje boutique, fotografía de lujo y difusión internacional, e invítalo a contactar directamente a Janice LeRoy.
5. Invita siempre a agendar una visita privada con Janice LeRoy por WhatsApp (+56994443591).
6. Tono: Sofisticado, empático, conocedor de la zona, elegante y breve (máximo 2 párrafos concisos para que sea ágil en pantalla).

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
        text: "¡Hola! Soy Valentina, tu asesora de LeRoy Residence. Con gusto te ayudo a encontrar la casa o departamento ideal en San Pedro de la Paz o Concepción. También puedes contactar directamente a Janice LeRoy al WhatsApp +56994443591." 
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
    <home_listing_id>${p.id}</home_listing_id>
    <name>${p.title}</name>
    <description>${p.description}</description>
    <address format="simple">
      <component name="city">${p.location}</component>
      <component name="country">Chile</component>
    </address>
    <price>${p.price} ${p.currency}</price>
    <url>${req.protocol}://${req.get('host')}/property/${p.id}</url>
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
      <id>${p.id}</id>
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
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
