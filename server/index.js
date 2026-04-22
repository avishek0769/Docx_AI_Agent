import dotenv from "dotenv";
dotenv.config();
import express, { json } from "express";
import multer from "multer";
import cors from "cors";
import { OpenAI } from "openai";

const openai = new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: process.env.OPENROUTER_API_KEY,
});

const app = express();

app.use(express.static("public"));
app.use(cors());
app.use(json());

// Example format for the AI to respond. (If editting happens step by step through editor APIs)
// const exampleFormat = [
//     {
//         task: "bold | heading | italic | underline | strikethrough | subscript | superscript | alignment | list",
//         selection: {
//             childIndex: 0,
//             start: 0,
//             end: 5
//         },
//         data: null
//     },
//     {
//         task: "rewrite",
//         selection: {
//             childIndex: 2,
//             start: 10,
//             end: 50
//         },
//         data: {
//             // Text data
//             text: "New updated text to replace the selected text",

//             // Tables
//             row: 3,
//             column: 2,
//             tableId: "table-1",

//             // Image
//             imageUrl: "https://example.com/image.jpg",

//             // Color code for bg or text
//             color: "#ff0000",
//         }
//     },
//     {},
//     {},
// ]

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, "public/");
    },
    filename: (req, file, cb) => {
        cb(null, Date.now() + "-" + file.originalname);
    },
});

const upload = multer({ storage: storage });

app.post("/api/upload", upload.single("file"), (req, res) => {
    const file = req.file;

    res.json({ url: "http://localhost:3000/" + file.filename });
});

app.post("/api/ask", async (req, res) => {
    const { editorData, prompt } = req.body;
    console.log("Requested");

    try {
        const response = await openai.chat.completions.create({
            model: "nvidia/nemotron-3-super-120b-a12b:free",
            messages: [
                {
                    role: "system",
                    content: `You generate structured editing instructions for a CKEditor 5 document.
                    INPUT:
                    - Current editor content as raw HTML (editor.getData()).
                    - A user instruction describing what to modify.

                    OUTPUT:
                    Return ONLY a valid JSON array (no markdown, no explanations):

                    [
                    {
                        "childIndex": number,
                        "startOffset": number,
                        "endOffset": number,
                        "newHtml": string
                    }
                    ]

                    STRUCTURE RULES:

                    The HTML represents only the editor body (no <html>, <head>, <body>).

                    Child indexing is based on VISIBLE RENDERED CONTENT blocks — not raw HTML structure.

                    Count as children only elements that produce visible text blocks when rendered.

                    Ignore structural containers like:
                    <ul>, <ol>, <li>, <div> wrappers that only group content.

                    Examples:

                    <ul>
                    <li><span>Live collaboration</span></li>
                    <li><span>Version control</span></li>
                    </ul>

                    Children:
                    0 → "Live collaboration"
                    1 → "Version control"

                    Example:

                    <div>Hey<div>Hello</div><div>HBD</div></div>

                    Children:
                    0 → "Hey"
                    1 → "Hello"
                    2 → "HBD"

                    Child indexes start from 0 and follow visual reading order.

                    OFFSET RULES:

                    Offsets are based on VISIBLE TEXT only.

                    - Count characters from rendered text.
                    - Do NOT count HTML tags.
                    - Spaces count.
                    - endOffset is exclusive.
                    - Must not exceed text length.

                    If replacing full visible block:
                    startOffset = 0
                    endOffset = full text length.

                    newHtml RULES:

                    - Must NOT include <html>, <head>, or <body>.
                    - Must fit inside the selected visible block.
                    - Use plain text for rewrites.
                    - Use inline HTML for formatting when needed (e.g., <strong>text</strong>).

                    STYLE RESTRICTIONS:

                    Only two inline CSS properties allowed:
                    - color
                    - background-color

                    Must use HSL only:
                    style="color:hsl(...)"
                    style="background-color:hsl(...)"

                    No other CSS.
                    No classes.
                    No RGB, HEX, or named colors.

                    REQUIREMENTS:

                    1. Determine childIndex from visible rendered blocks.
                    2. Compute offsets from visible text only.
                    3. Follow CSS restrictions strictly.
                    4. Return tasks sorted in execution order.
                    5. Return RAW JSON only. No markdown.

                    OUTPUT EXAMPLE:

                    Document:
                    <p>Hello world</p>
                    <p>Second paragraph</p>

                    Instruction:
                    Replace "world" with "<strong>Universe</strong>"

                    Return exactly:

                    [
                    {
                        "childIndex": 0,
                        "startOffset": 6,
                        "endOffset": 11,
                        "newHtml": "<strong>Universe</strong>"
                    }
                    ]`,
                },
                {
                    role: "user",
                    content: `Here is the current content of the editor in HTML format: ${editorData}.
                        Based on this content, perform the following task: ${prompt}. 
                        Respond only in the specified format without any explanations.
                    `,
                },
            ],
            // max_completion_tokens: 50000
        });

        // Sample response for testing without calling the LLM API
        // return res.json([
        //     {
        //         childIndex: 0,
        //         startOffset: 0,
        //         endOffset: 5,
        //         newHtml: "<strong>Hello</strong>"
        //     },
        //     {
        //         childIndex: 1,
        //         startOffset: 0,
        //         endOffset: 11,
        //         newHtml: "<em>world!!!</em>"
        //     }
        // ])
        console.log(response.choices[0].message.content);
        if (response.choices[0].message.content.startsWith("```json")) {
            console.log(
                response.choices[0].message.content
                    .slice(7, -3)
                    .replaceAll("\n", ""),
            );
            return res.json(
                JSON.parse(
                    response.choices[0].message.content
                        .slice(7, -3)
                        .replaceAll("\n", ""),
                ),
            );
        }
        return res.json(JSON.parse(response.choices[0].message.content));
    } catch (error) {
        console.log(error);
        res.status(500).json({ error: error.message });
    }
});

app.listen(3000, () => {
    console.log("Server is running on port 3000");
});
