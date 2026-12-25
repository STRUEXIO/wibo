import { uiText } from "./i18n.mjs";
/**
 * Designed built-in templates. Layout (headers, zones, axes, help) is
 * locked; notes, tables, kanban cards and timeline bars stay editable.
 */
import { C, kit } from "./template-kit.mjs";

const pad = (n) => String(n).padStart(2, "0");
const iso = (d) =>
  `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
/** First day of the current month and Monday of the current week (UTC). */
export function startDates(now = new Date()) {
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const day = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return { month: iso(month), week: iso(day) };
}

/** Numbered circle used as a step marker. */
const step = (k, x, y, n, fill = C.green) =>
  k.shape("ellipse", x, y, 56, 56, String(n), {
    fill,
    stroke: fill,
    ink: C.white,
    bold: true,
    size: 24,
    align: "center",
    valign: "middle",
  });

/* ------------------------------------------------------------ Präsentieren */

// 16:9 slides fill a projector without black bars.
const SLIDE_W = 1600,
  SLIDE_H = 900,
  SLIDE_GAP = 120,
  ROW_GAP = 200,
  LABEL_W = 560,
  SLIDES_X = 680,
  SLIDES_Y = 440;

const editableText = (k, x, y, w, h, text, o) =>
  k.text(x, y, w, h, text, { ...o, lock: "none" });

const slideTitle = (title, sub) => (k, x, y) => {
  editableText(k, x + 120, y + 290, SLIDE_W - 240, 130, title, {
    size: 84,
    bold: true,
    align: "center",
    ink: C.deep,
  });
  editableText(k, x + 120, y + 470, SLIDE_W - 240, 60, sub, {
    size: 34,
    align: "center",
    ink: C.muted,
  });
};
const slideSection = (title, sub) => (k, x, y) => {
  editableText(k, x + 120, y + 320, SLIDE_W - 240, 130, title, {
    size: 96,
    bold: true,
    align: "center",
    ink: C.deep,
  });
  editableText(k, x + 120, y + 490, SLIDE_W - 240, 60, sub, {
    size: 32,
    align: "center",
    italic: true,
    ink: C.muted,
  });
};
const slideContent = (title, body) => (k, x, y) => {
  editableText(k, x + 100, y + 80, SLIDE_W - 200, 90, title, {
    size: 56,
    bold: true,
    ink: C.deep,
  });
  editableText(k, x + 100, y + 240, SLIDE_W - 200, 420, body, {
    size: 38,
    ink: C.ink,
  });
};

/**
 * One row per topic, slides from left to right; the presentation runs row
 * by row. Frames stay unlocked so slides can be moved, resized and added.
 */
function slideDeck(k, { title, subtitle, help, rows, filled }) {
  const longest = Math.max(...rows.map((r) => r.slides.length));
  k.header(
    title,
    subtitle,
    SLIDES_X + longest * (SLIDE_W + SLIDE_GAP) - SLIDE_GAP,
  );
  k.help(0, 190, LABEL_W, help);
  let order = 0;
  rows.forEach((row, r) => {
    const y = SLIDES_Y + r * (SLIDE_H + ROW_GAP);
    const label = k.text(0, y + SLIDE_H / 2 - 70, LABEL_W - 40, 70, row.label, {
      size: 48,
      bold: true,
      ink: C.deep,
    });
    if (row.hint)
      k.group(
        label,
        k.text(0, y + SLIDE_H / 2 + 10, LABEL_W - 40, 40, row.hint, {
          size: 18,
          italic: true,
          ink: C.muted,
        }),
      );
    row.slides.forEach((slide, c) => {
      const x = SLIDES_X + c * (SLIDE_W + SLIDE_GAP);
      k.frame(x, y, SLIDE_W, SLIDE_H, slide.name, {
        color: slide.color ?? C.white,
        lock: "none",
        order: order++,
        ...(filled && slide.notes ? { description: slide.notes } : {}),
      });
      if (filled && slide.fill) slide.fill(k, x, y);
    });
  });
}

const deckHelp = () => [
  uiText("Eine Zeile = ein Thema, Folien von links nach rechts"),
  uiText("Folie auswählen → „Folie danach einfügen“"),
  uiText("Nach dem Umstellen: Rahmenübersicht → „Nach Anordnung sortieren“"),
  uiText("Rahmen präsentieren – Notizen stehen in der Referentenansicht"),
];

function topicRows() {
  const topic = (n, color) => ({
    label: uiText("Thema {0}", n),
    hint: uiText("Abschnittsfolie, dann Inhalte"),
    slides: [
      {
        name: uiText("Thema {0}", n),
        color,
        fill: slideSection(uiText("Thema {0}", n), uiText("Worum es in diesem Abschnitt geht")),
        notes: uiText("Überleitung: Warum ist dieses Thema wichtig?"),
      },
      ...[1, 2, 3].map((s) => ({
        name: uiText("Thema {0} · Folie {1}", n, s),
        fill: slideContent(
          uiText("Folientitel"),
          uiText("• Kernaussage in einem Satz\n• Beleg, Zahl oder Beispiel\n• Was folgt daraus?"),
        ),
        notes:
          uiText("Eine Botschaft pro Folie. Notizen hier in der Rahmenübersicht ergänzen."),
      })),
    ],
  });
  return [
    {
      label: "Start",
      hint: uiText("Titel und Überblick"),
      slides: [
        {
          name: uiText("Titelfolie"),
          color: C.mint,
          fill: slideTitle(uiText("Titel der Präsentation"), uiText("Name · Anlass · Datum")),
          notes:
            uiText("Begrüßen, sich vorstellen und das Ziel des Vortrags in einem Satz nennen."),
        },
        {
          name: "Agenda",
          fill: slideContent(
            "Agenda",
            uiText("1. Thema 1\n2. Thema 2\n3. Thema 3\n4. Zusammenfassung und Fragen"),
          ),
          notes: uiText("Kurz den Ablauf zeigen, damit alle wissen, was kommt."),
        },
      ],
    },
    topic(1, C.mint),
    topic(2, C.lilac),
    topic(3, C.peach),
    {
      label: uiText("Abschluss"),
      hint: uiText("Ergebnis und Dank"),
      slides: [
        {
          name: uiText("Zusammenfassung"),
          fill: slideContent(
            uiText("Das Wichtigste in Kürze"),
            uiText("• Erkenntnis 1\n• Erkenntnis 2\n• Nächster Schritt"),
          ),
          notes: uiText("Die drei Kernbotschaften wiederholen."),
        },
        {
          name: uiText("Danke & Fragen"),
          color: C.mint,
          fill: slideTitle(uiText("Vielen Dank!"), uiText("Fragen und Diskussion · Kontakt")),
          notes:
            uiText("Zu Fragen einladen; QR-Code zum Mitverfolgen ggf. noch einmal zeigen."),
        },
      ],
    },
  ];
}

function presentationTopics(k) {
  slideDeck(k, {
    title: uiText("Präsentation nach Themen"),
    subtitle:
      uiText("Titel und Agenda, drei Themen mit Abschnitts- und Inhaltsfolien, Abschluss – Zeile für Zeile präsentiert."),
    help: deckHelp(),
    rows: topicRows(),
    filled: true,
  });
}
function presentationTopicsEmpty(k) {
  slideDeck(k, {
    title: uiText("Präsentation nach Themen – nur Rahmen"),
    subtitle:
      uiText("Leere 16:9-Folien in Zeilen: Start, drei Themen, Abschluss. Inhalte frei gestalten."),
    help: deckHelp(),
    rows: topicRows(),
    filled: false,
  });
}
function shortTalkRows() {
  return [
    {
      label: uiText("Kurzvortrag"),
      hint: uiText("Fünf Folien, ca. 5 Minuten"),
      slides: [
        {
          name: uiText("Titel"),
          color: C.mint,
          fill: slideTitle(uiText("Worum geht es?"), uiText("Name · Datum")),
          notes: uiText("Thema und Ziel in einem Satz."),
        },
        {
          name: uiText("Ausgangslage"),
          fill: slideContent(
            uiText("Ausgangslage"),
            uiText("• Was ist heute so?\n• Wer ist betroffen?\n• Warum jetzt?"),
          ),
          notes: uiText("Das Problem greifbar machen – mit einem Beispiel."),
        },
        {
          name: uiText("Idee"),
          fill: slideContent(
            uiText("Unsere Idee"),
            uiText("• Was schlagen wir vor?\n• Wie funktioniert es?"),
          ),
          notes: uiText("Die Lösung einfach erklären."),
        },
        {
          name: uiText("Nutzen"),
          fill: slideContent(
            uiText("Was bringt es?"),
            uiText("• Nutzen für die Zielgruppe\n• Aufwand und Ressourcen\n• Woran wir Erfolg messen"),
          ),
          notes: uiText("Konkrete Wirkung und Aufwand nennen."),
        },
        {
          name: uiText("Nächste Schritte"),
          color: C.mint,
          fill: slideContent(
            uiText("Nächste Schritte"),
            uiText("• Was wir brauchen\n• Wer macht was bis wann\n• Vielen Dank – Fragen?"),
          ),
          notes: uiText("Mit einer klaren Bitte oder Entscheidung abschließen."),
        },
      ],
    },
  ];
}
function shortTalk(k) {
  slideDeck(k, {
    title: uiText("Kurzvortrag"),
    subtitle:
      uiText("Fünf Folien von der Ausgangslage bis zu den nächsten Schritten – für Pitch, Vorstellung oder Bericht."),
    help: deckHelp(),
    rows: shortTalkRows(),
    filled: true,
  });
}
function shortTalkEmpty(k) {
  slideDeck(k, {
    title: uiText("Kurzvortrag – nur Rahmen"),
    subtitle:
      uiText("Fünf leere 16:9-Folien in einer Zeile. Weitere Folien jederzeit einfügen."),
    help: deckHelp(),
    rows: shortTalkRows(),
    filled: false,
  });
}

/* ---------------------------------------------------------------- Workshop */

function workshopAgenda(k) {
  k.header(
    uiText("Workshop-Ablauf"),
    uiText("Ziele klären, Ablauf planen und im moderierten Modus Schritt für Schritt durchführen."),
    2000,
  );
  k.help(0, 190, 560, [
    uiText("Ziele und Ergebnisse festhalten"),
    uiText("Ablauftabelle mit Zeiten füllen"),
    uiText("Rahmen im Agenda-Bereich anpassen"),
    uiText("Moderation starten: Rahmen = Schritte"),
  ]);
  const goals = k.zone(0, 400, 560, 300, uiText("Ziele des Workshops"), C.mint, {
    hint: uiText("Was soll am Ende erreicht sein?"),
  });
  k.note(goals.x + 20, goals.y + 100, uiText("Ergebnis 1 …"), C.white, {
    w: 250,
    h: 160,
  });
  k.note(goals.x + 290, goals.y + 100, uiText("Ergebnis 2 …"), C.white, {
    w: 250,
    h: 160,
  });
  const park = k.zone(0, 730, 560, 250, uiText("Themenspeicher"), C.sand, {
    hint: uiText("Wichtiges, das gerade nicht passt"),
    dash: "dashed",
    stroke: "#d8c8a8",
  });
  k.note(park.x + 20, park.y + 100, uiText("Später klären: …"), C.yellow, {
    w: 250,
    h: 140,
  });
  k.table(
    620,
    190,
    [
      [uiText("Zeit"), "Block", uiText("Methode"), "Material", uiText("Wer")],
      ["09:00", uiText("Ankommen & Check-in"), uiText("Stimmungsrunde"), "Board", ""],
      ["09:15", uiText("Input"), uiText("Kurzvortrag"), uiText("Folien"), ""],
      ["09:45", uiText("Gruppenarbeit"), uiText("Kleingruppen"), uiText("Notizen"), ""],
      ["10:30", uiText("Ergebnisse"), uiText("Galerie"), "Board", ""],
      ["11:00", uiText("Abschluss"), uiText("Blitzlicht"), "", ""],
    ],
    {
      widths: [140, 400, 340, 280, 220],
      colors: [
        ["", "", "", "", ""],
        [C.mintLight, "", "", "", ""],
        [C.blueLight, "", "", "", ""],
        [C.peachLight, "", "", "", ""],
        [C.lilacLight, "", "", "", ""],
        [C.mintLight, "", "", "", ""],
      ],
    },
  );
  const blocks = [
    [uiText("Ankommen"), 15, uiText("Begrüßen, Ziel nennen, kurze Stimmungsrunde."), C.mint],
    [uiText("Input"), 30, uiText("Impuls geben und Fragen sammeln."), C.blue],
    [uiText("Gruppenarbeit"), 45, uiText("In Gruppen Ideen und Lösungen erarbeiten."), C.peach],
    [uiText("Ergebnisse"), 30, uiText("Gruppen stellen vor, alle ergänzen."), C.lilac],
    [uiText("Abschluss"), 15, uiText("Vereinbarungen und Blitzlicht."), C.mint],
  ];
  blocks.forEach(([title, minutes, description, color], i) => {
    const x = 620 + i * 280;
    k.frame(x, 560, 260, 420, `${i + 1} ${title}`, {
      order: i,
      minutes,
      description,
    });
    k.group(
      step(k, x + 20, 620, i + 1),
      k.text(x + 86, 616, 160, 70, uiText("{0} Minuten", minutes), {
        size: 16,
        bold: true,
        ink: C.muted,
        valign: "middle",
      }),
    );
    k.text(x + 20, 690, 220, 90, description, {
      size: 15,
      italic: true,
      ink: C.muted,
    });
    k.note(x + 20, 800, uiText("Notiz …"), color, { w: 220, h: 140, size: 16 });
  });
}

function checkin(k) {
  k.header(
    uiText("Check-in & Erwartungen"),
    uiText("Gut ankommen: Stimmung zeigen, Erwartungen teilen und Spielregeln vereinbaren."),
    1800,
  );
  const mood = k.zone(
    0,
    190,
    1800,
    320,
    uiText("Wie komme ich heute an?"),
    C.blueLight,
    {
      hint: uiText("Setzt eine kleine Notiz oder einen Punkt unter die passende Stimmung."),
    },
  );
  [
    [uiText("Voller Energie"), C.lime],
    [uiText("Gut dabei"), C.mint],
    [uiText("Geht so"), C.yellow],
    [uiText("Etwas müde"), C.peach],
    [uiText("Kopf noch woanders"), C.rose],
  ].forEach(([label, fill], i) =>
    k.shape("ellipse", mood.x + 40 + i * 350, mood.y + 110, 310, 100, label, {
      fill,
      stroke: fill,
      bold: true,
      align: "center",
      valign: "middle",
      size: 20,
    }),
  );
  const zones = [
    [
      uiText("Das erwarte ich"),
      C.mint,
      uiText("Was soll heute passieren?"),
      uiText("Klare nächste Schritte"),
    ],
    [
      uiText("Das befürchte ich"),
      C.peach,
      uiText("Was soll nicht passieren?"),
      uiText("Zu lange Diskussionen"),
    ],
    [
      uiText("Das bringe ich ein"),
      C.lilac,
      uiText("Wissen, Erfahrung, Energie"),
      uiText("Erfahrung aus Projekt X"),
    ],
  ];
  zones.forEach(([title, fill, hint, sample], i) => {
    const z = k.zone(i * 610, 550, 580, 520, title, fill, { hint });
    k.note(z.x + 20, z.y + 110, sample, C.white, { w: 250, h: 150 });
    k.note(z.x + 300, z.y + 110, "…", C.white, { w: 250, h: 150 });
  });
  const rules = k.zone(0, 1110, 1800, 260, uiText("Unsere Spielregeln"), C.sand, {
    hint: uiText("Gemeinsam ergänzen und zu Beginn bestätigen."),
  });
  [
    uiText("Ausreden lassen"),
    uiText("Handy lautlos"),
    uiText("Fragen sind willkommen"),
    uiText("Pausen einhalten"),
    uiText("Vertrauliches bleibt hier"),
  ].forEach((text, i) =>
    k.note(rules.x + 20 + i * 356, rules.y + 100, text, C.yellow, {
      w: 330,
      h: 120,
      align: "center",
      valign: "middle",
    }),
  );
}

function retroSailboat(k) {
  k.header(
    uiText("Retrospektive: Segelboot"),
    uiText("Was treibt uns an, was bremst uns, welche Risiken sehen wir – und wohin wollen wir?"),
    2000,
  );
  // Sea and sky
  const sky = k.shape("box", 0, 190, 1400, 470, "", {
    fill: C.blueLight,
    stroke: C.blueLight,
    z: 400,
  });
  const sea = k.shape("box", 0, 660, 1400, 440, "", {
    fill: "#a9d3f5",
    stroke: "#a9d3f5",
    z: 401,
  });
  k.group(sky, sea);
  // Island
  k.group(
    k.shape("ellipse", 1050, 560, 330, 140, uiText("Insel: unser Ziel"), {
      fill: C.lime,
      stroke: "#9cc95a",
      bold: true,
      align: "center",
      valign: "middle",
    }),
    k.text(1040, 230, 340, 60, uiText("Wohin wollen wir?"), {
      size: 22,
      bold: true,
      align: "center",
    }),
  );
  k.note(1110, 300, uiText("Unser Ziel …"), C.lime, { w: 220, h: 140 });
  // Boat
  const hull = k.shape("box", 500, 610, 380, 80, uiText("Wir"), {
    fill: "#b5651d",
    stroke: "#8a4b14",
    ink: C.white,
    bold: true,
    align: "center",
    valign: "middle",
    size: 22,
  });
  const mast = k.line(690, 330, 690, 610, { color: "#8a4b14", width: 4 });
  const sail = k.shape("diamond", 560, 340, 260, 250, "", {
    fill: C.white,
    stroke: C.muted,
  });
  const anchorLine = k.line(560, 690, 560, 930, {
    color: C.ink,
    width: 2,
    dash: "dashed",
  });
  const anchor = k.shape("ellipse", 515, 930, 90, 70, uiText("Anker"), {
    fill: C.grey,
    stroke: C.ink,
    size: 14,
    align: "center",
    valign: "middle",
  });
  k.group(hull, mast, sail, anchorLine, anchor);
  // Wind
  k.group(
    k.text(40, 220, 420, 50, uiText("Wind: Was treibt uns an?"), {
      size: 22,
      bold: true,
    }),
    k.line(380, 420, 520, 430, { arrow: true, color: C.green, width: 3 }),
    k.line(380, 500, 540, 500, { arrow: true, color: C.green, width: 3 }),
  );
  k.note(40, 290, uiText("Gute Zusammenarbeit"), C.mint, { w: 160, h: 120, size: 16 });
  k.note(210, 290, "…", C.mint, { w: 160, h: 120, size: 16 });
  // Anchor area
  k.text(40, 700, 400, 50, uiText("Anker: Was bremst uns?"), { size: 22, bold: true });
  k.note(40, 770, uiText("Zu viele Abstimmungen"), C.peach, {
    w: 180,
    h: 120,
    size: 16,
  });
  k.note(240, 770, "…", C.peach, { w: 180, h: 120, size: 16 });
  // Rocks
  k.group(
    k.shape("diamond", 950, 830, 140, 110, "", {
      fill: "#8f9a95",
      stroke: "#6c7772",
    }),
    k.shape("diamond", 1060, 870, 110, 90, "", {
      fill: "#a7b1ac",
      stroke: "#6c7772",
    }),
    k.text(900, 960, 480, 50, uiText("Klippen: Welche Risiken sehen wir?"), {
      size: 20,
      bold: true,
      ink: C.ink,
    }),
  );
  k.note(1190, 760, uiText("Risiko …"), C.rose, { w: 180, h: 120, size: 16 });
  // Actions
  k.help(1450, 190, 550, [
    uiText("Notizen an die passenden Stellen legen"),
    uiText("Ähnliches gruppieren und abstimmen"),
    uiText("Die wichtigsten Punkte in Maßnahmen übersetzen"),
  ]);
  k.text(1450, 400, 550, 50, uiText("Maßnahmen"), { size: 26, bold: true });
  k.table(
    1450,
    460,
    [
      [uiText("Was tun wir?"), uiText("Wer?"), uiText("Bis wann?")],
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
    ],
    { widths: [290, 130, 130], row: 56 },
  );
}

function retro4l(k) {
  k.header(
    uiText("Retrospektive: 4L"),
    uiText("Liked, Learned, Lacked, Longed for – vier Blickwinkel auf den letzten Zeitraum."),
    1800,
  );
  const quads = [
    [uiText("Gefallen"), uiText("Was hat uns gefallen?"), C.mint, 0, 190],
    [uiText("Gelernt"), uiText("Was haben wir gelernt?"), C.blue, 920, 190],
    [uiText("Gefehlt"), uiText("Was hat uns gefehlt?"), C.peach, 0, 640],
    [uiText("Gewünscht"), uiText("Was wünschen wir uns?"), C.lilac, 920, 640],
  ];
  for (const [title, hint, fill, x, y] of quads) {
    k.zone(x, y, 880, 420, title, fill, {
      hint,
      size: 28,
      ...(x ? { align: "right" } : {}),
    });
    const nx = x ? x + 390 : x + 30;
    k.note(nx, y + 120, "…", C.white, { w: 220, h: 150 });
    k.note(nx + 240, y + 120, "…", C.white, { w: 220, h: 150 });
  }
  k.shape("ellipse", 720, 555, 360, 140, uiText("Zeitraum:\n…"), {
    fill: C.white,
    stroke: C.green,
    strokeWidth: 3,
    bold: true,
    align: "center",
    valign: "middle",
    z: 2900,
    lock: "position",
  });
  k.text(0, 1100, 900, 50, uiText("Vereinbarungen"), { size: 26, bold: true });
  k.table(
    0,
    1160,
    [
      [uiText("Was ändern wir?"), uiText("Wer kümmert sich?"), uiText("Bis wann?"), uiText("Erledigt?")],
      ["", "", "", ""],
      ["", "", "", ""],
      ["", "", "", ""],
    ],
    { widths: [900, 360, 300, 240], row: 52 },
  );
}

/* ------------------------------------------------------------------- Ideas */

function brainstorm(k) {
  k.header(
    uiText("Ideenwerkstatt"),
    uiText("Von der Herausforderung über viele Ideen zur Bewertung und zu kleinen Experimenten."),
    2560,
  );
  const frames = [
    [uiText("Herausforderung"), 0, 520, 15, uiText("Die Frage gemeinsam schärfen.")],
    [
      uiText("Ideen sammeln"),
      560,
      700,
      20,
      uiText("Erst sammeln, nicht bewerten. Menge vor Qualität."),
    ],
    [uiText("Bewerten"), 1300, 700, 15, uiText("Ideen nach Nutzen und Aufwand einordnen.")],
    [uiText("Experimente"), 2040, 520, 15, uiText("Die besten Ideen klein ausprobieren.")],
  ];
  frames.forEach(([title, x, w, minutes, description], i) =>
    k.frame(x, 190, w, 760, `${i + 1} ${title}`, {
      order: i,
      minutes,
      description,
    }),
  );
  // 1 challenge
  k.text(30, 250, 460, 40, uiText("Wie könnten wir …"), {
    size: 22,
    bold: true,
    ink: C.green,
  });
  k.note(30, 300, uiText("… erreichen, dass …?"), C.mint, {
    w: 460,
    h: 200,
    size: 24,
    bold: true,
    align: "center",
    valign: "middle",
  });
  k.note(30, 530, uiText("Für wen lösen wir das?"), C.yellow, {
    w: 220,
    h: 150,
    size: 16,
  });
  k.note(270, 530, uiText("Woran erkennen wir Erfolg?"), C.yellow, {
    w: 220,
    h: 150,
    size: 16,
  });
  k.text(
    30,
    710,
    460,
    200,
    uiText("Tipp: Eine gute Frage ist offen, konkret und macht Lust auf Ideen."),
    {
      size: 15,
      italic: true,
      ink: C.muted,
    },
  );
  // 2 ideas
  const colors = [C.yellow, C.yellow, C.lilac, C.peach, C.yellow, C.blue];
  [
    uiText("Eine mutige Idee …"),
    uiText("Eine einfache Idee …"),
    uiText("Was wäre, wenn …?"),
    uiText("Das Gegenteil …"),
    uiText("Von anderen lernen …"),
    "…",
  ].forEach((text, i) =>
    k.note(
      590 + (i % 3) * 215,
      260 + Math.floor(i / 3) * 190,
      text,
      colors[i],
      {
        w: 200,
        h: 170,
        size: 17,
      },
    ),
  );
  k.zone(590, 660, 640, 260, uiText("Ideen-Cluster"), C.grey, {
    hint: uiText("Ähnliche Ideen hier zusammenschieben und benennen."),
    dash: "dashed",
    stroke: "#c8c8c8",
  });
  // 3 matrix
  const mx = 1380,
    my = 260,
    mw = 580,
    mh = 600;
  const q = [
    [uiText("Schnelle Erfolge"), C.mintLight, 0, 0],
    [uiText("Große Vorhaben"), C.blueLight, 1, 0],
    [uiText("Kleinigkeiten"), C.sand, 0, 1],
    [uiText("Lieber lassen"), C.roseLight, 1, 1],
  ];
  for (const [label, fill, cx, cy] of q)
    k.shape(
      "box",
      mx + cx * (mw / 2),
      my + cy * (mh / 2),
      mw / 2,
      mh / 2,
      label,
      {
        fill,
        stroke: C.white,
        strokeWidth: 3,
        size: 16,
        bold: true,
        ink: C.muted,
        align: cx ? "right" : "left",
        valign: cy ? "bottom" : "top",
        z: 600,
      },
    );
  k.group(
    k.line(mx - 20, my + mh, mx - 20, my - 10, {
      arrow: true,
      width: 2.5,
      color: C.ink,
    }),
    k.text(mx - 80, my - 40, 200, 30, uiText("Nutzen ↑"), { size: 16, bold: true }),
    k.line(mx - 20, my + mh + 20, mx + mw + 10, my + mh + 20, {
      arrow: true,
      width: 2.5,
      color: C.ink,
    }),
    k.text(mx + mw - 160, my + mh + 30, 200, 30, uiText("Aufwand →"), {
      size: 16,
      bold: true,
      align: "right",
    }),
  );
  // 4 experiments
  k.table(
    2070,
    260,
    [
      ["Experiment", uiText("Was lernen wir?"), uiText("Wer?")],
      ["", "", ""],
      ["", "", ""],
      ["", "", ""],
    ],
    { widths: [180, 180, 100], row: 70 },
  );
  k.note(2070, 580, uiText("Erster Schritt morgen: …"), C.lime, {
    w: 460,
    h: 160,
    size: 20,
    bold: true,
  });
}

function designThinking(k) {
  k.header(
    uiText("Design Thinking"),
    uiText("Fünf Phasen vom Verstehen bis zum Testen – und immer wieder zurück."),
    2300,
  );
  const phases = [
    [
      uiText("Verstehen"),
      C.mint,
      uiText("Wer ist betroffen? Was wissen wir schon?"),
      uiText("Interviews, Beobachtung, Recherche"),
    ],
    [
      uiText("Sichtweise"),
      C.blue,
      uiText("Was brauchen die Menschen wirklich?"),
      uiText("Persona, Empathy Map, Kernfrage"),
    ],
    [
      uiText("Ideen finden"),
      C.yellow,
      uiText("Wie könnten wir das lösen?"),
      uiText("Brainwriting, Crazy 8, Analogien"),
    ],
    [
      uiText("Prototyp"),
      C.peach,
      uiText("Wie machen wir die Idee greifbar?"),
      uiText("Skizze, Papiermodell, Rollenspiel"),
    ],
    [
      uiText("Testen"),
      C.lilac,
      uiText("Was lernen wir aus Rückmeldungen?"),
      uiText("Feedback-Raster, Beobachtung"),
    ],
  ];
  const bands = phases.map(([title, fill, question, methods], i) => {
    const x = i * 470;
    k.frame(x, 190, 430, 520, `${i + 1} ${title}`, {
      order: i,
      minutes: 20,
      description: question,
    });
    const band = k.shape("box", x + 20, 250, 390, 90, title, {
      fill,
      stroke: fill,
      size: 26,
      bold: true,
      align: "center",
      valign: "middle",
    });
    k.group(
      band,
      k.text(x + 20, 350, 390, 80, question, { size: 17, bold: true }),
      k.text(x + 20, 425, 390, 60, uiText("Methoden: {0}", methods), {
        size: 14,
        italic: true,
        ink: C.muted,
      }),
    );
    k.note(x + 20, 520, uiText("Erkenntnis …"), fill, { w: 185, h: 160, size: 16 });
    k.note(x + 225, 520, "…", fill, { w: 185, h: 160, size: 16 });
    return band;
  });
  for (let i = 0; i < bands.length - 1; i++)
    k.arrow(bands[i], bands[i + 1], { color: C.green, width: 3 });
  k.text(
    0,
    740,
    2300,
    40,
    uiText("Rückschleife: Nach dem Testen geht es oft zurück zu „Verstehen“ oder „Ideen finden“ – das ist gewollt."),
    {
      size: 17,
      italic: true,
      ink: C.muted,
      align: "center",
    },
  );
}

function empathyMap(k) {
  k.header(
    "Empathy Map",
    uiText("Sich in eine Person hineinversetzen: Was sagt, denkt, tut und fühlt sie?"),
    1600,
  );
  const quads = [
    [uiText("Sagt"), uiText("Zitate, Aussagen"), C.blue, 0, 190],
    [uiText("Denkt"), uiText("Gedanken, Überzeugungen"), C.lilac, 810, 190],
    ["Tut", uiText("Verhalten, Handlungen"), C.mint, 0, 710],
    [uiText("Fühlt"), uiText("Gefühle, Sorgen, Freude"), C.peach, 810, 710],
  ];
  for (const [title, hint, fill, x, y] of quads) {
    k.zone(x, y, 790, 500, title, fill, {
      hint,
      size: 28,
      ...(x ? { align: "right" } : {}),
    });
    const nx = x < 800 ? x + 30 : x + 330;
    const ny = y < 700 ? y + 110 : y + 280;
    k.note(nx, ny, "…", C.white, { w: 200, h: 150 });
    k.note(nx + 220, ny, "…", C.white, { w: 200, h: 150 });
  }
  k.shape("ellipse", 550, 540, 500, 340, "", {
    fill: C.white,
    stroke: C.green,
    strokeWidth: 4,
    z: 2800,
  });
  k.note(650, 610, uiText("Wer ist es?\nName, Rolle, Situation"), C.yellow, {
    w: 300,
    h: 200,
    align: "center",
    valign: "middle",
    bold: true,
  });
  const pains = k.zone(0, 1240, 790, 300, uiText("Schmerzpunkte"), C.rose, {
    hint: uiText("Was frustriert, hindert, ärgert?"),
  });
  k.note(pains.x + 30, pains.y + 110, "…", C.white, { w: 200, h: 150 });
  const gains = k.zone(810, 1240, 790, 300, uiText("Gewinne"), C.lime, {
    hint: uiText("Was wünscht sich die Person, was hilft ihr?"),
  });
  k.note(gains.x + 30, gains.y + 110, "…", C.white, { w: 200, h: 150 });
}

/* ---------------------------------------------------------------- Strategy */

function swot(k) {
  k.header(
    uiText("SWOT-Analyse"),
    uiText("Stärken und Schwächen (intern), Chancen und Risiken (extern) – und daraus Strategien ableiten."),
    1780,
  );
  k.group(
    k.shape("box", 160, 190, 800, 40, "hilfreich", {
      fill: C.green,
      stroke: C.green,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
    k.shape("box", 980, 190, 800, 40, "hinderlich", {
      fill: C.red,
      stroke: C.red,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
    k.shape("box", 0, 250, 140, 400, "intern", {
      fill: C.deep,
      stroke: C.deep,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
    k.shape("box", 0, 670, 140, 400, "extern", {
      fill: C.muted,
      stroke: C.muted,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
  );
  const quads = [
    [uiText("S – Stärken"), uiText("Was können wir besonders gut?"), C.mint, 160, 250],
    [uiText("W – Schwächen"), uiText("Wo haben wir Lücken?"), C.peach, 980, 250],
    [uiText("O – Chancen"), uiText("Welche Entwicklungen nutzen uns?"), C.blue, 160, 670],
    [uiText("T – Risiken"), uiText("Was könnte uns gefährden?"), C.rose, 980, 670],
  ];
  for (const [title, hint, fill, x, y] of quads) {
    k.zone(x, y, 800, 400, title, fill, { hint, size: 26 });
    k.note(x + 30, y + 120, "…", C.white, { w: 220, h: 150 });
    k.note(x + 270, y + 120, "…", C.white, { w: 220, h: 150 });
  }
  k.text(0, 1120, 1780, 50, uiText("Strategien ableiten"), { size: 26, bold: true });
  k.table(
    0,
    1180,
    [
      ["", uiText("Stärken nutzen"), uiText("Schwächen abbauen")],
      [
        uiText("Chancen"),
        uiText("Mit welchen Stärken nutzen wir Chancen?"),
        uiText("Welche Schwächen beheben wir, um Chancen zu nutzen?"),
      ],
      [
        uiText("Risiken"),
        uiText("Wie wehren wir Risiken mit Stärken ab?"),
        uiText("Wie vermeiden wir, dass Schwächen auf Risiken treffen?"),
      ],
    ],
    {
      widths: [220, 780, 780],
      row: 80,
      colors: [
        ["", "", ""],
        [C.blueLight, "", ""],
        [C.roseLight, "", ""],
      ],
    },
  );
}

function eisenhower(k) {
  k.header(
    uiText("Eisenhower-Matrix"),
    uiText("Aufgaben nach Wichtigkeit und Dringlichkeit sortieren – und entscheiden, was zuerst kommt."),
    1660,
  );
  k.group(
    k.shape("box", 200, 190, 720, 50, "dringend", {
      fill: C.deep,
      stroke: C.deep,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
    k.shape("box", 940, 190, 720, 50, uiText("nicht dringend"), {
      fill: C.muted,
      stroke: C.muted,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
    k.shape("box", 0, 260, 180, 480, "wichtig", {
      fill: C.deep,
      stroke: C.deep,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
    k.shape("box", 0, 760, 180, 480, uiText("nicht wichtig"), {
      fill: C.muted,
      stroke: C.muted,
      ink: C.white,
      bold: true,
      align: "center",
      valign: "middle",
    }),
  );
  const quads = [
    [uiText("A · Sofort erledigen"), uiText("Selbst und zeitnah"), C.rose, 200, 260],
    [uiText("B · Einplanen"), uiText("Termin setzen, selbst erledigen"), C.mint, 940, 260],
    [uiText("C · Abgeben"), uiText("Wer kann das übernehmen?"), C.yellow, 200, 760],
    [uiText("D · Weglassen"), uiText("Bewusst nicht tun"), C.grey, 940, 760],
  ];
  for (const [title, hint, fill, x, y] of quads) {
    k.zone(x, y, 720, 480, title, fill, { hint, size: 26 });
    k.note(x + 30, y + 120, uiText("Aufgabe …"), C.white, { w: 200, h: 130, size: 16 });
  }
  k.help(
    0,
    1280,
    1660,
    [
      uiText("Alle Aufgaben als Notizen sammeln"),
      uiText("In die passenden Felder ziehen"),
      uiText("A heute angehen, B in den Kalender, C übergeben, D streichen"),
    ],
    { h: 160 },
  );
}

function stakeholder(k) {
  k.header(
    uiText("Stakeholder-Analyse"),
    uiText("Wer ist beteiligt, wie stark ist Einfluss und Interesse – und wie binden wir sie ein?"),
    1900,
  );
  const mx = 120,
    my = 200,
    s = 460;
  const q = [
    [uiText("Zufriedenstellen"), uiText("großer Einfluss, wenig Interesse"), C.blue, 0, 0],
    [uiText("Eng einbinden"), uiText("großer Einfluss, großes Interesse"), C.mint, 1, 0],
    [uiText("Beobachten"), uiText("wenig Einfluss, wenig Interesse"), C.grey, 0, 1],
    [uiText("Informieren"), uiText("wenig Einfluss, großes Interesse"), C.yellow, 1, 1],
  ];
  for (const [title, hint, fill, cx, cy] of q)
    k.zone(mx + cx * (s + 20), my + cy * (s + 20), s, s, title, fill, { hint });
  k.group(
    k.line(mx - 30, my + 2 * s + 20, mx - 30, my - 10, {
      arrow: true,
      width: 3,
      color: C.ink,
    }),
    k.text(-40, my + s - 20, 120, 40, uiText("Einfluss"), { size: 16, bold: true }),
    k.line(mx - 30, my + 2 * s + 50, mx + 2 * s + 30, my + 2 * s + 50, {
      arrow: true,
      width: 3,
      color: C.ink,
    }),
    k.text(mx + s - 60, my + 2 * s + 60, 160, 30, uiText("Interesse"), {
      size: 16,
      bold: true,
      align: "center",
    }),
  );
  k.note(mx + s + 40, my + 130, uiText("z. B. Geschäftsführung"), C.white, {
    w: 180,
    h: 110,
    size: 16,
  });
  k.note(mx + s + 40, my + s + 150, uiText("z. B. Nutzende"), C.white, {
    w: 180,
    h: 110,
    size: 16,
  });
  k.text(1140, 200, 760, 50, uiText("Steckbriefe"), { size: 26, bold: true });
  k.table(
    1140,
    260,
    [
      [uiText("Wer?"), uiText("Erwartung"), uiText("Haltung"), uiText("Maßnahme")],
      ["", "", "", ""],
      ["", "", "", ""],
      ["", "", "", ""],
      ["", "", "", ""],
      ["", "", "", ""],
    ],
    { widths: [180, 220, 120, 240], row: 64 },
  );
  k.help(1140, 700, 760, [
    uiText("Beteiligte als Notizen in die Matrix legen"),
    uiText("Wichtige Personen im Steckbrief beschreiben"),
    uiText("Haltung: + unterstützt, o neutral, – kritisch"),
  ]);
}

function okr(k) {
  k.header(
    uiText("Ziele & Schlüsselergebnisse (OKR)"),
    uiText("Ein klares Ziel, drei messbare Ergebnisse und die Vorhaben, die dorthin führen."),
    1900,
  );
  k.group(
    k.text(160, 190, 400, 40, uiText("Ziel – qualitativ, motivierend"), {
      size: 16,
      bold: true,
      ink: C.muted,
    }),
    k.text(680, 190, 600, 40, uiText("Schlüsselergebnisse – messbar, von X auf Y"), {
      size: 16,
      bold: true,
      ink: C.muted,
    }),
    k.text(1380, 190, 520, 40, uiText("Vorhaben – was wir dafür tun"), {
      size: 16,
      bold: true,
      ink: C.muted,
    }),
  );
  [0, 1, 2].forEach((row) => {
    const y = 240 + row * 360;
    k.shape("box", 0, y, 1900, 330, "", {
      fill: row % 2 ? C.white : C.mintLight,
      stroke: C.mintLight,
      z: 300,
    });
    k.shape("ellipse", 30, y + 125, 90, 80, uiText("Ziel {0}", row + 1), {
      fill: C.green,
      stroke: C.green,
      ink: C.white,
      bold: true,
      size: 15,
      align: "center",
      valign: "middle",
    });
    const goal = k.note(160, y + 30, uiText("Ziel {0}: …", row + 1), C.mint, {
      w: 420,
      h: 270,
      size: 22,
      bold: true,
      valign: "middle",
    });
    [0, 1, 2].forEach((r) => {
      const kr = k.note(
        680,
        y + 20 + r * 100,
        uiText("KR {0}.{1}: von … auf …", row + 1, r + 1),
        C.yellow,
        {
          w: 600,
          h: 88,
          size: 17,
          valign: "middle",
        },
      );
      k.arrow(goal, kr, {
        from: "right",
        to: "left",
        color: C.green,
        width: 2,
      });
    });
    k.note(1380, y + 30, uiText("Vorhaben …"), C.lilac, { w: 240, h: 130, size: 16 });
    k.note(1640, y + 30, "…", C.lilac, { w: 240, h: 130, size: 16 });
  });
}

/* ---------------------------------------------------------------- Projects */

function projectStart(k, dates) {
  k.header(
    uiText("Projektstart"),
    uiText("Projektsteckbrief, Team, Risiken und grobe Meilensteine auf einen Blick."),
    2160,
  );
  const cells = [
    [uiText("Ziel"), uiText("Was wollen wir erreichen?"), C.mint],
    [uiText("Nutzen"), uiText("Wem hilft das Ergebnis?"), C.lime],
    [uiText("Zielgruppe"), uiText("Für wen machen wir das?"), C.blue],
    [uiText("Gehört dazu"), uiText("Umfang des Projekts"), C.yellow],
    [uiText("Gehört nicht dazu"), uiText("Bewusste Grenzen"), C.peach],
    [uiText("Erfolg heißt …"), uiText("Woran messen wir das?"), C.lilac],
  ];
  cells.forEach(([title, hint, fill], i) => {
    const x = (i % 3) * 360,
      y = 190 + Math.floor(i / 3) * 290;
    k.zone(x, y, 340, 270, title, fill, { hint });
    k.note(x + 20, y + 100, "…", C.white, { w: 300, h: 150 });
  });
  k.text(1120, 190, 1040, 40, uiText("Team & Rollen"), { size: 24, bold: true });
  k.table(
    1120,
    240,
    [
      [uiText("Rolle"), uiText("Name"), uiText("Aufgabe")],
      [uiText("Projektleitung"), "", ""],
      [uiText("Auftraggeber*in"), "", ""],
      ["Team", "", ""],
      [uiText("Beratung"), "", ""],
    ],
    { widths: [260, 300, 480] },
  );
  k.text(1120, 490, 1040, 40, uiText("Risiken"), { size: 24, bold: true });
  k.table(
    1120,
    540,
    [
      [uiText("Risiko"), uiText("Wahrscheinlich"), uiText("Auswirkung"), uiText("Gegenmaßnahme")],
      ["", "hoch", "mittel", ""],
      ["", "mittel", "hoch", ""],
      ["", "", "", ""],
    ],
    {
      widths: [340, 180, 180, 340],
      colors: [
        ["", "", "", ""],
        ["", C.roseLight, C.peachLight, ""],
        ["", C.peachLight, C.roseLight, ""],
        ["", "", "", ""],
      ],
    },
  );
  k.timeline(
    0,
    800,
    { start: dates.month, unit: "month", count: 6 },
    [
      [0, 1, uiText("Auftakt & Planung"), C.mint],
      [1, 2, uiText("Umsetzung Teil 1"), C.yellow],
      [3, 2, uiText("Umsetzung Teil 2"), C.yellow],
      [5, 1, uiText("Abschluss & Übergabe"), C.lilac],
      [2, 1, uiText("Zwischenstand"), C.peach],
    ],
    { title: uiText("Meilensteine"), slot: 360 },
  );
}

function projectTimeline(k, dates) {
  k.header(
    uiText("Projektzeitplan"),
    uiText("Phasen als Balken über mehrere Wochen ziehen. Breite = Dauer; alles ordnet sich automatisch ein."),
    2160,
  );
  const frame = k.timeline(
    0,
    190,
    { start: dates.week, unit: "week", count: 12 },
    [
      [0, 2, uiText("Analyse"), C.blue],
      [2, 2, uiText("Konzept"), C.lilac],
      [4, 4, uiText("Umsetzung"), C.yellow],
      [8, 2, "Test", C.peach],
      [10, 2, uiText("Einführung"), C.mint],
      [0, 12, uiText("Kommunikation & Abstimmung mit Beteiligten"), C.grey],
      [3, 1, uiText("Freigabe"), C.rose],
      [9, 1, uiText("Abnahme"), C.rose],
    ],
    { title: uiText("Zeitplan"), slot: 180 },
  );
  const y = frame.y + frame.height + 60;
  const legend = k.zone(0, y, 700, 330, uiText("Legende"), C.sand, {});
  [
    [uiText("Analyse & Konzept"), C.blue],
    [uiText("Umsetzung"), C.yellow],
    [uiText("Test & Einführung"), C.peach],
    [uiText("Meilenstein / Freigabe"), C.rose],
    [uiText("Laufende Aufgaben"), C.grey],
  ].forEach(([label, fill], i) =>
    k.group(
      k.shape("box", legend.x + 20, legend.y + 70 + i * 48, 60, 36, "", {
        fill,
        stroke: fill,
      }),
      k.text(legend.x + 100, legend.y + 72 + i * 48, 560, 36, label, {
        size: 17,
        valign: "middle",
      }),
    ),
  );
  k.text(760, y, 1400, 40, uiText("Meilensteine"), { size: 24, bold: true });
  k.table(
    760,
    y + 50,
    [
      [uiText("Meilenstein"), uiText("Datum"), uiText("Verantwortlich"), "Status"],
      [uiText("Konzept freigegeben"), "", "", "offen"],
      [uiText("Umsetzung abgeschlossen"), "", "", "offen"],
      [uiText("Abnahme"), "", "", "offen"],
      [uiText("Einführung"), "", "", "offen"],
    ],
    {
      widths: [560, 240, 360, 240],
      colors: [
        ["", "", "", ""],
        ["", "", "", C.yellow],
        ["", "", "", C.yellow],
        ["", "", "", C.yellow],
        ["", "", "", C.yellow],
      ],
    },
  );
}

function decision(k) {
  k.header(
    uiText("Entscheidungsvorlage"),
    uiText("Frage klären, Optionen vergleichen, gewichtet bewerten und nachvollziehbar entscheiden."),
    2000,
  );
  const steps = [
    uiText("Frage klären"),
    uiText("Optionen sammeln"),
    uiText("Bewerten"),
    uiText("Entscheiden"),
  ].map((label, i) =>
    k.shape("box", i * 520, 190, 440, 70, `${i + 1}  ${label}`, {
      fill: i === 3 ? C.green : C.mint,
      stroke: i === 3 ? C.green : C.mint,
      ink: i === 3 ? C.white : C.ink,
      bold: true,
      size: 20,
      align: "center",
      valign: "middle",
    }),
  );
  for (let i = 0; i < 3; i++)
    k.arrow(steps[i], steps[i + 1], { color: C.green, width: 3 });
  const q = k.zone(0, 300, 620, 320, uiText("Die Frage"), C.blueLight, {
    hint: uiText("Was genau entscheiden wir – und bis wann?"),
  });
  k.note(q.x + 20, q.y + 100, uiText("Sollen wir …?"), C.white, {
    w: 580,
    h: 190,
    size: 22,
    bold: true,
  });
  const o = k.zone(660, 300, 1340, 320, uiText("Optionen"), C.yellow, {
    hint: uiText("Kurz beschreiben: Was heißt diese Option konkret?"),
  });
  [uiText("Option A: …"), uiText("Option B: …"), uiText("Option C: …")].forEach((text, i) =>
    k.note(o.x + 20 + i * 440, o.y + 100, text, C.white, { w: 420, h: 190 }),
  );
  k.text(0, 650, 1200, 40, uiText("Bewertung (Punkte 1–5, Gewicht in %)"), {
    size: 22,
    bold: true,
  });
  k.table(
    0,
    700,
    [
      [uiText("Kriterium"), uiText("Gewicht"), "Option A", "Option B", "Option C"],
      [uiText("Kosten"), "25 %", "", "", ""],
      [uiText("Aufwand"), "20 %", "", "", ""],
      [uiText("Wirkung"), "30 %", "", "", ""],
      [uiText("Risiko"), "15 %", "", "", ""],
      [uiText("Akzeptanz"), "10 %", "", "", ""],
      [uiText("Ergebnis"), "100 %", "", "", ""],
    ],
    {
      widths: [560, 240, 400, 400, 400],
      colors: [
        ["", "", "", "", ""],
        ["", "", "", "", ""],
        ["", "", "", "", ""],
        ["", "", "", "", ""],
        ["", "", "", "", ""],
        ["", "", "", "", ""],
        [C.mint, C.mint, C.mint, C.mint, C.mint],
      ],
    },
  );
  const d = k.zone(0, 1040, 980, 280, uiText("Entscheidung"), C.mint, {});
  k.note(d.x + 20, d.y + 70, uiText("Wir entscheiden uns für …"), C.white, {
    w: 940,
    h: 180,
    size: 22,
    bold: true,
  });
  const n = k.zone(
    1020,
    1040,
    980,
    280,
    uiText("Begründung & nächste Schritte"),
    C.lilacLight,
    {},
  );
  k.note(n.x + 20, n.y + 70, uiText("Weil …"), C.white, { w: 460, h: 180 });
  k.note(n.x + 500, n.y + 70, uiText("Als Nächstes …"), C.white, { w: 460, h: 180 });
}

/* --------------------------------------------------------------- Education */

function lesson(k) {
  k.header(
    uiText("Unterrichtsplanung"),
    uiText("Eine Stunde oder Einheit planen: Ziele, Ablauf, Differenzierung und Reflexion."),
    2000,
  );
  k.table(
    0,
    190,
    [
      [uiText("Fach"), uiText("Klasse / Gruppe"), uiText("Thema"), uiText("Datum"), uiText("Dauer")],
      ["", "", "", "", uiText("45 Minuten")],
    ],
    { widths: [400, 400, 400, 400, 400] },
  );
  const zones = [
    [uiText("Lernziele"), uiText("Die Lernenden können …"), C.mint],
    [uiText("Vorwissen"), uiText("Was bringen sie mit?"), C.blue],
    [uiText("Material & Medien"), uiText("Was wird gebraucht?"), C.peach],
  ];
  zones.forEach(([title, hint, fill], i) => {
    const z = k.zone(i * 680, 320, 640, 320, title, fill, { hint });
    k.note(z.x + 20, z.y + 100, "…", C.white, { w: 290, h: 180 });
    k.note(z.x + 330, z.y + 100, "…", C.white, { w: 290, h: 180 });
  });
  k.text(0, 680, 2000, 40, uiText("Verlauf"), { size: 24, bold: true });
  k.table(
    0,
    730,
    [
      [
        uiText("Phase"),
        uiText("Zeit"),
        uiText("Inhalt / Lehrkraft"),
        uiText("Lernende"),
        uiText("Sozialform"),
        "Material",
      ],
      [uiText("Einstieg"), "5'", "", "", uiText("Plenum"), ""],
      [uiText("Erarbeitung"), "20'", "", "", uiText("Partnerarbeit"), ""],
      [uiText("Sicherung"), "10'", "", "", uiText("Plenum"), ""],
      [uiText("Übung / Transfer"), "5'", "", "", uiText("Einzelarbeit"), ""],
      [uiText("Abschluss"), "5'", "", "", uiText("Plenum"), ""],
    ],
    {
      widths: [220, 100, 560, 560, 240, 320],
      row: 60,
      colors: [
        ["", "", "", "", "", ""],
        [C.mintLight, "", "", "", "", ""],
        [C.blueLight, "", "", "", "", ""],
        [C.lilacLight, "", "", "", "", ""],
        [C.peachLight, "", "", "", "", ""],
        [C.sand, "", "", "", "", ""],
      ],
    },
  );
  const diff = k.zone(0, 1140, 980, 300, uiText("Differenzierung"), C.lilac, {
    hint: uiText("Hilfen, Zusatzaufgaben, unterschiedliche Zugänge"),
  });
  k.note(diff.x + 20, diff.y + 100, uiText("Für Schnelle: …"), C.white, {
    w: 300,
    h: 170,
  });
  k.note(diff.x + 340, diff.y + 100, uiText("Mit Hilfe: …"), C.white, {
    w: 300,
    h: 170,
  });
  const ref = k.zone(1020, 1140, 980, 300, uiText("Nach der Stunde"), C.sand, {
    hint: uiText("Was hat funktioniert, was ändere ich?"),
  });
  k.note(ref.x + 20, ref.y + 100, "…", C.yellow, { w: 300, h: 170 });
}

function experiment(k) {
  k.header(
    uiText("Experiment-Protokoll"),
    uiText("Forschen wie in der Wissenschaft: Frage, Vermutung, Versuch, Beobachtung und Auswertung."),
    2000,
  );
  const top = [
    [uiText("Forschungsfrage"), uiText("Was wollen wir herausfinden?"), C.blue],
    [uiText("Vermutung"), uiText("Was glauben wir – und warum?"), C.lilac],
    [uiText("Material & Aufbau"), uiText("Was brauchen wir? Skizze!"), C.peach],
  ];
  const bottom = [
    [
      uiText("Auswertung & Ergebnis"),
      uiText("Stimmt die Vermutung? Was folgt daraus?"),
      C.mint,
    ],
    [uiText("Beobachtung"), uiText("Was sehen, messen, hören wir?"), C.yellow],
    [uiText("Durchführung"), uiText("Schritt für Schritt – was tun wir?"), C.sky],
  ];
  const zones = [];
  top.forEach(([title, hint, fill], i) => {
    const z = k.zone(i * 700, 190, 600, 340, `${i + 1} ${title}`, fill, {
      hint,
    });
    k.note(z.x + 20, z.y + 110, "…", C.white, { w: 560, h: 200 });
    zones.push(z);
  });
  const row2 = bottom.map(([title, hint, fill], i) => {
    const z = k.zone(i * 700, 620, 600, 340, `${6 - i} ${title}`, fill, {
      hint,
    });
    k.note(z.x + 20, z.y + 110, "…", C.white, { w: 560, h: 200 });
    return z;
  });
  zones.push(...row2.reverse());
  for (let i = 0; i < zones.length - 1; i++)
    k.arrow(zones[i], zones[i + 1], { color: C.green, width: 3 });
  k.text(0, 1000, 1300, 40, uiText("Messwerte"), { size: 24, bold: true });
  k.table(
    0,
    1050,
    [
      [uiText("Versuch"), uiText("Größe 1 (Einheit)"), uiText("Größe 2 (Einheit)"), uiText("Bemerkung")],
      ["1", "", "", ""],
      ["2", "", "", ""],
      ["3", "", "", ""],
      ["4", "", "", ""],
      [uiText("Mittelwert"), "", "", ""],
    ],
    { widths: [200, 320, 320, 460] },
  );
  k.shape(
    "box",
    1360,
    1000,
    640,
    300,
    uiText("Sicherheit\n• Schutzbrille und Kittel?\n• Was darf nicht passieren?\n• Wer hilft im Notfall?"),
    {
      fill: C.roseLight,
      stroke: C.red,
      strokeWidth: 2,
      dash: "dashed",
      size: 18,
    },
  );
}

function reflection(k) {
  k.header(
    uiText("Lernreflexion"),
    uiText("Wo stehe ich? Selbsteinschätzung auf der Zielscheibe und 3-2-1-Rückblick."),
    1800,
  );
  const cx = 470,
    cy = 720;
  const rings = [
    [430, C.mintLight, uiText("Fange ich gerade an")],
    [320, C.mint, uiText("Klappt mit Hilfe")],
    [210, C.lime, uiText("Kann ich gut")],
    [100, C.green, uiText("Sicher!")],
  ];
  const parts = rings.map(([r, fill]) =>
    k.shape("ellipse", cx - r, cy - r, 2 * r, 2 * r, "", {
      fill,
      stroke: C.white,
      strokeWidth: 3,
    }),
  );
  parts.push(
    k.line(cx - 430, cy, cx + 430, cy, { color: C.white, width: 3 }),
    k.line(cx, cy - 430, cx, cy + 430, { color: C.white, width: 3 }),
  );
  rings.forEach(([r, , label], i) =>
    parts.push(
      k.text(cx + 8, cy - r + 6, 200, 26, label, {
        size: 13,
        bold: true,
        ink: i === 3 ? C.white : C.ink,
      }),
    ),
  );
  k.group(...parts);
  [
    [uiText("Ich verstehe das Thema"), 20, 230],
    [uiText("Ich kann es erklären"), 700, 230],
    [uiText("Ich kann es anwenden"), 20, 1170],
    [uiText("Ich finde Fehler"), 700, 1170],
  ].forEach(([label, x, y]) =>
    k.text(x, y, 300, 40, label, { size: 18, bold: true }),
  );
  k.text(
    20,
    1220,
    900,
    40,
    uiText("Setze je Aussage eine kleine Notiz so nah an die Mitte, wie es für dich passt."),
    {
      size: 15,
      italic: true,
      ink: C.muted,
    },
  );
  const three = k.zone(
    1000,
    190,
    800,
    380,
    uiText("3 Dinge, die ich gelernt habe"),
    C.mint,
    {},
  );
  [0, 1, 2].forEach((i) =>
    k.note(three.x + 20 + i * 255, three.y + 80, `${i + 1}. …`, C.white, {
      w: 240,
      h: 170,
    }),
  );
  const two = k.zone(
    1000,
    600,
    800,
    320,
    uiText("2 Dinge, die ich spannend fand"),
    C.yellow,
    {},
  );
  [0, 1].forEach((i) =>
    k.note(two.x + 20 + i * 385, two.y + 80, "…", C.white, { w: 370, h: 170 }),
  );
  const one = k.zone(
    1000,
    950,
    800,
    300,
    uiText("1 Frage, die ich noch habe"),
    C.lilac,
    {},
  );
  k.note(one.x + 20, one.y + 80, "?", C.white, { w: 760, h: 170 });
  const next = k.zone(
    0,
    1290,
    1800,
    200,
    uiText("Mein nächster Schritt"),
    C.peachLight,
    {},
  );
  k.note(next.x + 20, next.y + 70, uiText("Als Nächstes übe ich …"), C.peach, {
    w: 1760,
    h: 110,
    size: 20,
  });
}

/* -------------------------------------------------------------------- Team */

function meeting(k) {
  k.header(
    uiText("Besprechung & Protokoll"),
    uiText("Tagesordnung, Notizen, Entscheidungen und Aufgaben an einem Ort – direkt im Termin mitschreiben."),
    1800,
  );
  k.table(
    0,
    190,
    [
      [uiText("Datum"), uiText("Ort / Link"), "Moderation", uiText("Protokoll"), uiText("Teilnehmende")],
      ["", "", "", "", ""],
    ],
    { widths: [240, 360, 260, 260, 680] },
  );
  k.text(0, 310, 880, 40, uiText("Tagesordnung"), { size: 24, bold: true });
  k.table(
    0,
    360,
    [
      [uiText("Nr."), uiText("Thema"), uiText("Ziel"), uiText("Zeit"), uiText("Wer")],
      ["1", uiText("Begrüßung & Rückblick"), "Info", "5'", ""],
      ["2", "", uiText("Entscheidung"), "", ""],
      ["3", "", uiText("Austausch"), "", ""],
      ["4", uiText("Verschiedenes"), "Info", "5'", ""],
    ],
    { widths: [70, 380, 190, 100, 140], row: 52 },
  );
  const notes = k.zone(0, 660, 880, 420, uiText("Notizen"), C.yellow, {
    hint: uiText("Wichtige Punkte aus der Diskussion"),
  });
  k.note(notes.x + 20, notes.y + 100, "…", C.white, { w: 260, h: 150 });
  k.note(notes.x + 300, notes.y + 100, "…", C.white, { w: 260, h: 150 });
  const dec = k.zone(920, 310, 880, 330, uiText("Entscheidungen"), C.mint, {
    hint: uiText("Was wurde beschlossen?"),
  });
  k.note(dec.x + 20, dec.y + 100, uiText("Beschluss 1: …"), C.white, {
    w: 410,
    h: 190,
  });
  k.note(dec.x + 450, dec.y + 100, uiText("Beschluss 2: …"), C.white, {
    w: 410,
    h: 190,
  });
  k.text(920, 660, 880, 40, uiText("Aufgaben"), { size: 24, bold: true });
  k.table(
    920,
    710,
    [
      [uiText("Aufgabe"), uiText("Wer?"), uiText("Bis wann?"), "Status"],
      ["", "", "", "offen"],
      ["", "", "", "offen"],
      ["", "", "", "offen"],
      ["", "", "", "offen"],
    ],
    {
      widths: [420, 160, 160, 140],
      row: 52,
      colors: [
        ["", "", "", ""],
        ["", "", "", C.yellow],
        ["", "", "", C.yellow],
        ["", "", "", C.yellow],
        ["", "", "", C.yellow],
      ],
    },
  );
  k.note(920, 990, uiText("Nächster Termin: …"), C.sky, {
    w: 880,
    h: 90,
    size: 20,
    bold: true,
    valign: "middle",
  });
}

function teamCanvas(k) {
  k.header(
    uiText("Team-Canvas"),
    uiText("Gemeinsam klären, wer wir sind, wofür wir stehen und wie wir zusammenarbeiten."),
    1800,
  );
  const left = [
    [uiText("Menschen & Rollen"), uiText("Wer ist dabei, wer macht was?"), C.blue],
    [uiText("Gemeinsame Ziele"), uiText("Was wollen wir zusammen erreichen?"), C.mint],
    [uiText("Persönliche Ziele"), uiText("Was will jede*r für sich mitnehmen?"), C.lime],
  ];
  const right = [
    [uiText("Werte"), uiText("Was ist uns wichtig?"), C.lilac],
    [uiText("Bedürfnisse"), uiText("Was brauchen wir voneinander?"), C.peach],
    [uiText("Regeln & Abläufe"), uiText("Wie arbeiten und entscheiden wir?"), C.yellow],
  ];
  left.forEach(([title, hint, fill], i) => {
    const z = k.zone(0, 190 + i * 300, 560, 280, title, fill, { hint });
    k.note(z.x + 20, z.y + 100, "…", C.white, { w: 250, h: 150, size: 16 });
  });
  right.forEach(([title, hint, fill], i) => {
    const z = k.zone(1240, 190 + i * 300, 560, 280, title, fill, { hint });
    k.note(z.x + 20, z.y + 100, "…", C.white, { w: 250, h: 150, size: 16 });
  });
  k.zone(600, 190, 600, 880, uiText("Unser Zweck"), C.mintLight, {
    hint: uiText("Warum gibt es uns als Team?"),
    size: 26,
  });
  k.shape("ellipse", 640, 420, 520, 420, "", {
    fill: C.white,
    stroke: C.green,
    strokeWidth: 3,
    dash: "dashed",
  });
  k.note(720, 530, uiText("Wir sind da, um …"), C.mint, {
    w: 360,
    h: 200,
    size: 22,
    bold: true,
    align: "center",
    valign: "middle",
  });
  const strengths = k.zone(
    0,
    1110,
    880,
    260,
    uiText("Stärken & Fähigkeiten"),
    C.mint,
    {},
  );
  k.note(strengths.x + 20, strengths.y + 70, "…", C.white, {
    w: 250,
    h: 160,
    size: 16,
  });
  const weak = k.zone(920, 1110, 880, 260, uiText("Schwächen & Risiken"), C.rose, {});
  k.note(weak.x + 20, weak.y + 70, "…", C.white, { w: 250, h: 160, size: 16 });
}

function eventPlanning(k, dates) {
  k.header(
    uiText("Veranstaltungsplanung"),
    uiText("Eckdaten, Zeitplan, Aufgaben und Budget für eine Veranstaltung an einem Ort."),
    2240,
  );
  k.text(0, 190, 1000, 40, uiText("Eckdaten"), { size: 24, bold: true });
  k.table(
    0,
    240,
    [
      [uiText("Was"), "Details"],
      [uiText("Anlass"), ""],
      [uiText("Datum & Uhrzeit"), ""],
      [uiText("Ort"), ""],
      [uiText("Zielgruppe"), ""],
      [uiText("Teilnehmende (erwartet)"), ""],
      [uiText("Verantwortlich"), ""],
    ],
    { widths: [320, 700] },
  );
  k.text(1080, 190, 1160, 40, "Budget", { size: 24, bold: true });
  k.table(
    1080,
    240,
    [
      [uiText("Posten"), uiText("Geplant"), uiText("Tatsächlich"), uiText("Notiz")],
      [uiText("Raum"), "", "", ""],
      [uiText("Verpflegung"), "", "", ""],
      [uiText("Technik"), "", "", ""],
      [uiText("Material & Druck"), "", "", ""],
      [uiText("Werbung"), "", "", ""],
      [uiText("Summe"), "", "", ""],
    ],
    {
      widths: [380, 220, 220, 340],
      colors: [
        ["", "", "", ""],
        ["", "", "", ""],
        ["", "", "", ""],
        ["", "", "", ""],
        ["", "", "", ""],
        ["", "", "", ""],
        [C.mint, C.mint, C.mint, C.mint],
      ],
    },
  );
  const timeline = k.timeline(
    0,
    620,
    { start: dates.month, unit: "month", count: 4 },
    [
      [0, 1, uiText("Konzept & Rahmen"), C.blue],
      [1, 2, uiText("Einladung & Werbung"), C.yellow],
      [1, 1, uiText("Referierende anfragen"), C.lilac],
      [3, 1, uiText("Veranstaltung"), C.mint],
      [2, 1, uiText("Technik & Ablauf proben"), C.peach],
    ],
    { title: uiText("Zeitplan"), slot: 560 },
  );
  k.kanban(
    0,
    timeline.y + timeline.height + 60,
    [uiText("Offen"), uiText("In Arbeit"), uiText("Wartet auf Rückmeldung"), uiText("Erledigt")],
    [
      [
        [uiText("Raum reservieren"), C.yellow],
        [uiText("Catering anfragen"), C.yellow],
      ],
      [[uiText("Einladung schreiben"), C.mint]],
      [[uiText("Zusage Referentin"), C.peach]],
      [[uiText("Termin festgelegt"), C.grey]],
    ],
    { title: uiText("Aufgaben"), col: 560 },
  );
}

const define = (id, title, description, category, build, dates) => {
  const k = kit(id.replace("builtin:", ""));
  build(k, dates);
  return { id, title, description, category, elements: k.elements };
};

/** Designed templates (without the hand-made kanban and mindmap ones). */
export function libraryTemplates(dates = startDates()) {
  return [
    define(
      "builtin:workshop",
      uiText("Workshop-Ablauf"),
      uiText("Ziele, Ablauftabelle und fünf Rahmen für den moderierten Ablauf mit Zeiten."),
      "workshop",
      workshopAgenda,
      dates,
    ),
    define(
      "builtin:checkin",
      uiText("Check-in & Erwartungen"),
      uiText("Stimmungsbarometer, Erwartungen und Befürchtungen sowie gemeinsame Spielregeln."),
      "workshop",
      checkin,
      dates,
    ),
    define(
      "builtin:retro",
      uiText("Retrospektive: Segelboot"),
      uiText("Antrieb, Bremsen, Risiken und Ziel als Bild – mit Maßnahmentabelle."),
      "workshop",
      retroSailboat,
      dates,
    ),
    define(
      "builtin:retro-4l",
      uiText("Retrospektive: 4L"),
      uiText("Gefallen, gelernt, gefehlt, gewünscht – und daraus Vereinbarungen."),
      "workshop",
      retro4l,
      dates,
    ),
    define(
      "builtin:presentation-topics",
      uiText("Präsentation nach Themen"),
      uiText("Titelfolie, Agenda, drei Themen mit je einer Abschnitts- und drei Inhaltsfolien sowie Abschluss – mit Platzhaltern und Sprechnotizen."),
      "present",
      presentationTopics,
      dates,
    ),
    define(
      "builtin:presentation-topics-empty",
      uiText("Präsentation nach Themen – nur Rahmen"),
      uiText("Dieselbe Gliederung in Zeilen, aber nur leere 16:9-Rahmen zum freien Gestalten."),
      "present",
      presentationTopicsEmpty,
      dates,
    ),
    define(
      "builtin:presentation-short",
      uiText("Kurzvortrag"),
      uiText("Fünf Folien in einer Zeile: Titel, Ausgangslage, Idee, Nutzen, nächste Schritte – mit Platzhaltern."),
      "present",
      shortTalk,
      dates,
    ),
    define(
      "builtin:presentation-short-empty",
      uiText("Kurzvortrag – nur Rahmen"),
      uiText("Fünf leere 16:9-Rahmen in einer Zeile für einen kurzen Vortrag."),
      "present",
      shortTalkEmpty,
      dates,
    ),
    define(
      "builtin:brainstorm",
      uiText("Ideenwerkstatt"),
      uiText("Herausforderung schärfen, Ideen sammeln, nach Nutzen und Aufwand bewerten, Experimente planen."),
      "ideas",
      brainstorm,
      dates,
    ),
    define(
      "builtin:design-thinking",
      uiText("Design Thinking"),
      uiText("Fünf Phasen mit Leitfragen, Methoden und Platz für Erkenntnisse."),
      "ideas",
      designThinking,
      dates,
    ),
    define(
      "builtin:empathy-map",
      "Empathy Map",
      uiText("Sagt, denkt, tut, fühlt – mit Schmerzpunkten und Gewinnen einer Person."),
      "ideas",
      empathyMap,
      dates,
    ),
    define(
      "builtin:swot",
      uiText("SWOT-Analyse"),
      uiText("Stärken, Schwächen, Chancen und Risiken mit Strategietabelle."),
      "strategy",
      swot,
      dates,
    ),
    define(
      "builtin:eisenhower",
      uiText("Eisenhower-Matrix"),
      uiText("Aufgaben nach wichtig und dringend sortieren."),
      "strategy",
      eisenhower,
      dates,
    ),
    define(
      "builtin:stakeholder",
      uiText("Stakeholder-Analyse"),
      uiText("Einfluss-Interesse-Matrix mit Steckbriefen und Maßnahmen."),
      "strategy",
      stakeholder,
      dates,
    ),
    define(
      "builtin:okr",
      uiText("Ziele & Schlüsselergebnisse"),
      uiText("Drei Ziele mit je drei messbaren Ergebnissen und Vorhaben."),
      "strategy",
      okr,
      dates,
    ),
    define(
      "builtin:planning",
      uiText("Projektstart"),
      uiText("Projektsteckbrief, Team, Risiken und Meilensteine über sechs Monate."),
      "projects",
      projectStart,
      dates,
    ),
    define(
      "builtin:timeline",
      uiText("Projektzeitplan"),
      uiText("Zwölf Wochen mit Phasenbalken, Legende und Meilensteintabelle."),
      "projects",
      projectTimeline,
      dates,
    ),
    define(
      "builtin:decision",
      uiText("Entscheidungsvorlage"),
      uiText("Frage, Optionen, gewichtete Bewertung und dokumentierte Entscheidung."),
      "projects",
      decision,
      dates,
    ),
    define(
      "builtin:lesson",
      uiText("Unterrichtsplanung"),
      uiText("Lernziele, Verlaufsplan mit Phasen, Differenzierung und Reflexion."),
      "education",
      lesson,
      dates,
    ),
    define(
      "builtin:experiment",
      uiText("Experiment-Protokoll"),
      uiText("Vom Forschen bis zur Auswertung – mit Messwerttabelle und Sicherheitshinweisen."),
      "education",
      experiment,
      dates,
    ),
    define(
      "builtin:reflection",
      uiText("Lernreflexion"),
      uiText("Zielscheibe zur Selbsteinschätzung und 3-2-1-Rückblick."),
      "education",
      reflection,
      dates,
    ),
    define(
      "builtin:meeting",
      uiText("Besprechung & Protokoll"),
      uiText("Tagesordnung, Notizen, Entscheidungen und Aufgaben mit Status."),
      "team",
      meeting,
      dates,
    ),
    define(
      "builtin:team-canvas",
      uiText("Team-Canvas"),
      uiText("Zweck, Ziele, Rollen, Werte und Regeln eines Teams."),
      "team",
      teamCanvas,
      dates,
    ),
    define(
      "builtin:event",
      uiText("Veranstaltungsplanung"),
      uiText("Eckdaten, Budget, Zeitplan und Aufgabenboard für eine Veranstaltung."),
      "team",
      eventPlanning,
      dates,
    ),
  ];
}
