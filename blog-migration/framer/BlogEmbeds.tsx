// Synced from github.com/dev-momos-marketing/mkt-automation (blog-migration/framer/BlogEmbeds.tsx) by
// npm run setup. Edit it there: changes made in Framer are overwritten by the next setup run.
//
// Puts a blog post's embeds where its text says so. The post's Content field has a line like
// ⟦embed:Eo0D3eGLd⟧ where each embed goes, and its Embeds field holds the code for each one:
//   <template data-embed="Eo0D3eGLd"> …HTML… </template>
// On the blog template, place this component after the text connected to Content, and connect its
// "Embeds" property to the Embeds field. It shows nothing itself.
//
// - Embeds without scripts are in the page's HTML from the server, hidden, so Google reads them as
//   it does today; in the browser each one moves to its marker line, which is then hidden, inside a
//   shadow root so the post's text styles don't reach it. Wide ones scroll sideways on small screens.
// - Embeds with scripts run in a sandboxed frame at their marker that grows to fit, as Framer's
//   Embed did, loading as they scroll near.
// - A marker without matching code is hidden, so visitors never see it.
// - It also sets the size of the post's H2 and H3 headings (the "Headings" properties): the text
//   styles the template's text uses are shared with the rest of the site and are too big for an
//   article. The CSS is in the server's HTML, so the headings never jump. The same CSS gives
//   numbered lists small, light number circles and keeps the text (and the frame around it)
//   within the screen's width on tablets and phones.
// - It puts a tool's logo before its numbered H2 ("2. Medallia"), for the tools in TOOL_LOGOS.
import { useEffect, useRef } from "react"
import { addPropertyControls, ControlType, RenderTarget } from "framer"

const MARKER = /^\s*⟦embed:([A-Za-z0-9_-]+)⟧\s*$/
const BLOCK = /<template data-embed="([A-Za-z0-9_-]+)">\n?([\s\S]*?)\n?<\/template>/g
const MESSAGE = "momos-blog-embed:height"

// Tool name, as in its heading → its logo in Framer. Written by npm run tool-logos -- --apply.
// tool-logos:start
const TOOL_LOGOS: Record<string, string> = {
    "ABC Fitness": "https://framerusercontent.com/images/RCt4etiy6mqJyX1aeCJrOdzOkM.png",
    "Ada": "https://framerusercontent.com/images/2s4JPexBIsZX4T6WXEKOGE7FO34.png",
    "Aircall": "https://framerusercontent.com/images/DYvKMOtJP3aeV5cARFqbq12n9w.png",
    "Akia": "https://framerusercontent.com/images/EIySf1SYxUrI50qoXb88teNZnc.png",
    "Alchemer Reputation Management": "https://framerusercontent.com/images/5Rm6BxvFK8uUCBZIn3U27jlq30.png",
    "Alchemer Survey": "https://framerusercontent.com/images/hfVJF06cHFu2K0L47Tpv49aYcc.png",
    "Asksuite": "https://framerusercontent.com/images/IZmwBeAqGFq98BitZcELCKLrsGs.png",
    "Bazaarvoice": "https://framerusercontent.com/images/AhQ1bbvNgJQm6Sdp1PB7BHu6Mc.png",
    "Bikky": "https://framerusercontent.com/images/NUmLGljhdDp7oSv0333qOQZTmE.png",
    "Birdeye": "https://framerusercontent.com/images/XdiF1IRyX45hIhpnBFsQ9j8aR8w.png",
    "Bookboost": "https://framerusercontent.com/images/nWKIYH8outOiysbZ1cCoJ1s.png",
    "Brand24": "https://framerusercontent.com/images/aLo0Qw1dbSdkM6B6kpuFEhmJs.png",
    "BrightLocal": "https://framerusercontent.com/images/pUUSZXjz1EvMTf6lWHmsihBETBc.png",
    "Broadly": "https://framerusercontent.com/images/JNc6S1VgfqXDQcjv17NQpnew.png",
    "Caliber": "https://framerusercontent.com/images/H1amAnJK95T4pqJpOyGPsJ7IDqo.png",
    "Canary Technologies": "https://framerusercontent.com/images/Zm5X6E8LNn2165ZSA1POTp5ekow.png",
    "Chatmeter (now Alchemer Reputation Management)": "https://framerusercontent.com/images/5Rm6BxvFK8uUCBZIn3U27jlq30.png",
    "Chattermill": "https://framerusercontent.com/images/0CXwzLGR58d2coN6zkytQfjis9M.png",
    "Cloutly": "https://framerusercontent.com/images/WLdWapEYTgLgteaRvpc4US8HlA.png",
    "Club OS": "https://framerusercontent.com/images/1Yygt7IHGw0nz5COr4oPnJwaXjg.png",
    "Connexup": "https://framerusercontent.com/images/kY2H1J9iZmTprheo9AqQWFQs.png",
    "Customer Alliance": "https://framerusercontent.com/images/YqC1ipCi0xzJiYqi0QtaSjLBWJo.png",
    "DemandHub": "https://framerusercontent.com/images/C2UmwUBfHogGBWy5mVDFVDxDf4E.png",
    "Digital Air Strike": "https://framerusercontent.com/images/vt64PaWX3ggBwU5IkcLDUddOg.png",
    "DRB": "https://framerusercontent.com/images/nrWPZoZGQggJgUF9ZblnfOeE8.png",
    "Drift": "https://framerusercontent.com/images/RCHG8ljX0Yt5e6eXpjicv6VWEeQ.png",
    "Duve": "https://framerusercontent.com/images/ampDC4RvxQuQOgg2On3vJ3CIbHo.png",
    "Eat App": "https://framerusercontent.com/images/CpBCusFSCTlRi9rfeUVmeJCAavk.png",
    "Eat App Review Management": "https://framerusercontent.com/images/CpBCusFSCTlRi9rfeUVmeJCAavk.png",
    "EverWash": "https://framerusercontent.com/images/xnLV4vS7nQNX8fPhAQwfoHc87zs.png",
    "Feefo": "https://framerusercontent.com/images/3RumDt7Xb9Xa0vr9lOiJWkmY8.png",
    "Fishbowl by GoTab": "https://framerusercontent.com/images/N2GoXhUiberLBu5S2rOT2EpzwY.png",
    "Fivestars by SumUp": "https://framerusercontent.com/images/81mMc2wKDBsa3kos9neGCifZDs.png",
    "Fivestars by SumUp (SumUp Connect)": "https://framerusercontent.com/images/81mMc2wKDBsa3kos9neGCifZDs.png",
    "Freshdesk": "https://framerusercontent.com/images/3sgi1hDr3Lf8jhbFyW1GAVH5XE.png",
    "Front": "https://framerusercontent.com/images/GY9gwwd4kaNGf2d3EbFb0DY3U.png",
    "GatherUp": "https://framerusercontent.com/images/K7YjpZebTvQZQJbmZX5uxDJKOWY.png",
    "Gladly": "https://framerusercontent.com/images/o1vFnQvqg8y0AmB3i2FcYb1Y.png",
    "Gorgias": "https://framerusercontent.com/images/9TPz1hyoFVs8gLYOOje3jhFIn4.png",
    "Grade.us": "https://framerusercontent.com/images/efIux8QIF2Nc0nfUBziQWrSaOig.png",
    "GuestRevu": "https://framerusercontent.com/images/fmWFN2aGyMGGsd47uqFsHBzbz8.png",
    "Hapana": "https://framerusercontent.com/images/TuerNTKIFxHFJd3kxEAdcsqpzo.png",
    "Help Scout": "https://framerusercontent.com/images/nW7MSufSXPH5HO8etrXLU0vtAM.png",
    "HiJiffy": "https://framerusercontent.com/images/vIusVqsRzS4U2JjjxkxYXXJer40.png",
    "Hootsuite": "https://framerusercontent.com/images/NDWOrLNjsVun1bejwzl2nKxHA.png",
    "Housecall Pro": "https://framerusercontent.com/images/GKSyEl2Cd0elEoQlTnghKaIpVw.png",
    "HubSpot Service Hub": "https://framerusercontent.com/images/0LLoHMwhMkX99Xv9Uc0e8XwYY.png",
    "Incentivio": "https://framerusercontent.com/images/zaqI49UWrQJIsz1rduDsk8FfKQw.png",
    "InMoment": "https://framerusercontent.com/images/weVEtNeInI4h6KIsFx9rLwS0.png",
    "Intercom (by Fin, a Salesforce company)": "https://framerusercontent.com/images/V4MYvRoxQVKLRcr2fWquGcWdq0.png",
    "Jobber": "https://framerusercontent.com/images/OTKSfoo0vZBH8xCvONjXoG0qt7A.png",
    "Kenect": "https://framerusercontent.com/images/BeHc9E6w2A9hgTEWdTDrwofsEgc.png",
    "Kustomer": "https://framerusercontent.com/images/oTc02xGUWkpSPTjXysqMEU3wgC4.png",
    "Lightspeed Loyalty": "https://framerusercontent.com/images/vQZYunGR2EilrneesrXGfQYhFNs.png",
    "LiveAgent": "https://framerusercontent.com/images/oIBCxcM5MVLszbI4emQ0Q2si2wo.png",
    "Lunchbox": "https://framerusercontent.com/images/6L8XOBaooroJmrUO81M1XLetJSs.png",
    "MagicReply": "https://framerusercontent.com/images/mg8eOWA13iyUdlUFwhPa5Yp0Tw.png",
    "Malou": "https://framerusercontent.com/images/sUh3Yv2umUpNiJJq1K5YFA7B2J8.png",
    "MARA": "https://framerusercontent.com/images/gQAz3gzTiBoRnADGeejBTALecsg.png",
    "Marqii": "https://framerusercontent.com/images/lbHLVOXIlWSqaplJj27P8oZEIqE.png",
    "Medallia": "https://framerusercontent.com/images/hucarxofbayXfxEnwHyZI6H4vM.png",
    "Momos": "https://framerusercontent.com/images/p3lBx3hHHST1tBpKcSerBJOPso.png",
    "NexHealth": "https://framerusercontent.com/images/Q0OlNLOKRwCNaKNnqGaDOz8fP1s.png",
    "NiceJob": "https://framerusercontent.com/images/rh2LHiVIflhrxfRrCNvmm6LkLfs.png",
    "Nuxa (now Semperi)": "https://framerusercontent.com/images/YFabLIOBTipRXufPVqPL75NfbVY.png",
    "Olo Engage": "https://framerusercontent.com/images/hfnBMfpC2pqW9r4Oq7JqfW2Or0.png",
    "OpenTable": "https://framerusercontent.com/images/wdRKkxMKwdoaeLG5lt2oaHUxM.png",
    "Ovation": "https://framerusercontent.com/images/fPOKJvi7DgTYENpWHMSG2VwO8uw.png",
    "PAR Punchh": "https://framerusercontent.com/images/DTfAkU1aFWUMgR7rJT69s8qho.png",
    "Paytronix": "https://framerusercontent.com/images/jXALgIAVQGXlpCsb6VkX4L2nV0.png",
    "Pluspoint": "https://framerusercontent.com/images/gPechul0WAXgmHe2Ziuan3IETY.png",
    "Podium": "https://framerusercontent.com/images/Y94n50mfXER4sdXOk1FbkRyhyeg.png",
    "PowerReviews": "https://framerusercontent.com/images/hvqVL4JeP4sBlLbOHJaDVJESJkk.png",
    "Praising.ai": "https://framerusercontent.com/images/3lsJsLUhacksL8Rd6AXPT1cHY.png",
    "Qualtrics": "https://framerusercontent.com/images/MAbuTJQKoQBn8YiDYMIhlN6mLSI.png",
    "Quivio by Sonny's": "https://framerusercontent.com/images/Svo6LX3xI7V4vo7AN0375TMAUSc.png",
    "rater8": "https://framerusercontent.com/images/HxuWpjufxpecM21DN84EWyXKQQg.png",
    "Re:amaze": "https://framerusercontent.com/images/Qas89YIDM6P4S9VVvOna1HL6vI.png",
    "RepliFast": "https://framerusercontent.com/images/xMcDgnGzRuJhKKCBiKGiNPxXpvI.png",
    "RepuGen": "https://framerusercontent.com/images/vB6K1dwpqit9JgQ4048aK8vS4.png",
    "Reputation": "https://framerusercontent.com/images/YLfpZ5PItgEFOQZHFtqoXfRw8.png",
    "Resy": "https://framerusercontent.com/images/UAPXgFerMGOoBQKDAOXi3F0.png",
    "RevenueWell": "https://framerusercontent.com/images/xgKpSn13dOt5IicupysnrdcmK74.png",
    "REVIEWS.io": "https://framerusercontent.com/images/3Ex54GvmRYHDq5WRNySQAy74KIw.png",
    "ReviewTrackers": "https://framerusercontent.com/images/yslVFEDCkeHT8OPRp8SAfKC3lH4.png",
    "Revinate": "https://framerusercontent.com/images/2L2lGEEcvEhZXXSHKwGt7RU.png",
    "Rinsed": "https://framerusercontent.com/images/Ulg8qyWbm8GLevXzjCrFpRh80.png",
    "Rio SEO": "https://framerusercontent.com/images/IGnMhz50WpBHg8LXCAEUo3KY2M0.png",
    "Salesforce Service Cloud (Agentforce Service)": "https://framerusercontent.com/images/K3GLkNTBDQ7fOlabs8a8oGAbYs.png",
    "Semrush Local": "https://framerusercontent.com/images/pYAkYhrS3I0P03VcHhO44Y0vrZo.png",
    "ServiceTitan Marketing Pro Reputation": "https://framerusercontent.com/images/ksPFQnLu0ZRzBVtOU2jpuOWs0vM.png",
    "SevenRooms": "https://framerusercontent.com/images/El1zIg303mQG2RuCjDwtu25azw.png",
    "Shiji ReviewPro": "https://framerusercontent.com/images/lB370MnQXEgrVVDTNZXdqZXx4.png",
    "SMG": "https://framerusercontent.com/images/gX7KEAT09aE8P9DKi4Xy8IMkgAM.png",
    "SMG (Service Management Group)": "https://framerusercontent.com/images/gX7KEAT09aE8P9DKi4Xy8IMkgAM.png",
    "SOCi": "https://framerusercontent.com/images/NiFt2caEcaCftCuFDByqjk7r2Q.png",
    "SpotOn": "https://framerusercontent.com/images/c3BJEKtG8FCrlxdfMAfb6PXpVBY.png",
    "SpotOn Loyalty": "https://framerusercontent.com/images/c3BJEKtG8FCrlxdfMAfb6PXpVBY.png",
    "Sprinklr Service": "https://framerusercontent.com/images/E18PcsJsMT77rVcYFLgjYUkHcM.png",
    "Sprout Social": "https://framerusercontent.com/images/OwRao4AzC4e2EodEY6jsXQrrcA.png",
    "Stamp Me": "https://framerusercontent.com/images/0ozbHMncwP715wHGx6cOojnbj5Q.png",
    "Superorder": "https://framerusercontent.com/images/XEZ5JqRbz4uNa7q1jg1f4QGQg.png",
    "SurveyMonkey": "https://framerusercontent.com/images/Oy7Gk4KOvao79ZTmOHazTQ51q2Q.png",
    "Swell": "https://framerusercontent.com/images/8VFqb2aIcHD177YsjkEBpsCTK04.png",
    "Synup": "https://framerusercontent.com/images/Xj3R7GVkel4dC7PTPDLhp9N2yU4.png",
    "Tattle": "https://framerusercontent.com/images/W9vV6l2IFoccbKGL0S9VhCwYSA.png",
    "Thanx": "https://framerusercontent.com/images/ZQAIEonOsIklOpw1nlu1325Suc.png",
    "TheFork Manager": "https://framerusercontent.com/images/B0Lk03TrNZG56UTQqJAZZmgWm6s.png",
    "Tidio": "https://framerusercontent.com/images/rG3ZsreWFsF5ZK7GXiHixRKvQcE.png",
    "Toast Loyalty": "https://framerusercontent.com/images/BxCvxIcBEg5Ruxl1N7HQrZemYlY.png",
    "Toast Tables": "https://framerusercontent.com/images/BxCvxIcBEg5Ruxl1N7HQrZemYlY.png",
    "Trustpilot": "https://framerusercontent.com/images/4Q8BCuQKM4dpTc9Oj7Va7UirBs8.png",
    "TrustYou": "https://framerusercontent.com/images/uulTidVpqLAOx1Z3zjJlR8kNWxY.png",
    "Uberall": "https://framerusercontent.com/images/e78Pqbbtm9ySnxtFBVzakWR30g.png",
    "Vendasta": "https://framerusercontent.com/images/C19A2Td3gVhyuKRFXOpQiGg8D3Y.png",
    "Way Car Wash": "https://framerusercontent.com/images/S4P3Dx3Fl6OK98w2C5gf0YWWelc.png",
    "Weave": "https://framerusercontent.com/images/vVqgVTgpcCX7rEMR1sC7ahc4U.png",
    "Widewail": "https://framerusercontent.com/images/3ETHnuNfnO8BnJMajuawXCqLks.png",
    "Yelp Guest Manager": "https://framerusercontent.com/images/f0iBwVxQF7zbwCsKembZFBQMxc.png",
    "Yext": "https://framerusercontent.com/images/8DFlY36d5hgVs3w7yDdSb6PjTk.png",
    "Yotpo Reviews": "https://framerusercontent.com/images/EwimJYNRkfmRdIw64VIOPxiug.png",
    "Zenchef": "https://framerusercontent.com/images/dbkxPUqycENt2llvomMa0bOlDds.png",
    "Zendesk": "https://framerusercontent.com/images/DXp7YrqJMIpaHuAABuitWTIyU.png",
    "Zoho Desk": "https://framerusercontent.com/images/Gut2C59hhnidnG97jl3Ie3rKX4s.png"
}
// tool-logos:end

// "2. Medallia" → Medallia's logo; "5. Alchemer Reputation Management (formerly Chatmeter)" too.
// Upper and lower case don't matter. Headings that don't start with a number, and tools without a
// logo, get none.
export function toolLogo(heading: string, logos: Record<string, string> = TOOL_LOGOS): string | undefined {
    const name = heading.trim().match(/^\d+\.\s+(.+?)(?:\s*\([^)]*\))?$/)?.[1]?.toLowerCase()
    return Object.entries(logos).find(([tool]) => tool.toLowerCase() === name)?.[1]
}

type Props = { embeds: string; spacing: number; h2: number; h3: number }

/**
 * @framerSupportedLayoutWidth any
 * @framerSupportedLayoutHeight auto
 */
export default function BlogEmbeds({ embeds = "", spacing = 24, h2 = 36, h3 = 28 }: Props) {
    const ref = useRef<HTMLDivElement>(null)
    const entries = parse(embeds)
    const onCanvas = RenderTarget.current() === RenderTarget.canvas

    useEffect(() => {
        if (onCanvas || !ref.current) return
        const sources = ref.current
        const placed = new Map<string, HTMLElement>()

        // The logo is a CSS ::before on the heading, so the heading's own content isn't touched.
        const addLogos = () => {
            for (const h of Array.from(document.querySelectorAll<HTMLElement>('[data-framer-component-type="RichTextContainer"] h2'))) {
                const logo = toolLogo(h.textContent ?? "")
                if (logo) {
                    h.dataset.toolLogo = ""
                    h.style.setProperty("--tool-logo", `url("${logo}")`)
                } else if (h.dataset.toolLogo != null) {
                    delete h.dataset.toolLogo
                    h.style.removeProperty("--tool-logo")
                }
            }
        }

        const place = () => {
            addLogos()
            for (const p of Array.from(document.querySelectorAll<HTMLElement>("p"))) {
                const id = p.textContent?.match(MARKER)?.[1]
                if (!id || p.dataset.embedPlaced) continue
                p.dataset.embedPlaced = "true"
                p.style.display = "none"
                const html = entries.get(id)
                if (html == null) {
                    console.warn(`BlogEmbeds: no code for ⟦embed:${id}⟧ in the Embeds field.`)
                    continue
                }
                const box = placed.get(id) ?? document.createElement("div")
                if (!placed.has(id)) {
                    box.dataset.embed = id
                    box.style.cssText = `width:100%;margin:${spacing}px 0`
                    if (hasScript(html)) box.appendChild(frame(id, html))
                    else {
                        // The box sits inside the post's text, so the text's styles (paragraph
                        // spacing, heading sizes) would reach the embed's own tags. A shadow root
                        // keeps them apart, as the embed's own frame did on the old layout. The
                        // server-rendered copy is moved in, so the HTML isn't parsed twice.
                        const root = box.shadowRoot ?? box.attachShadow({ mode: "open" })
                        root.innerHTML = `<style>:host{all:initial;display:block;width:100%;max-width:100%;overflow-x:auto;font-family:inherit}</style>`
                        const source = sources.querySelector<HTMLElement>(`[data-embed-source="${id}"]`)
                        if (source?.firstChild) while (source.firstChild) root.appendChild(source.firstChild)
                        else {
                            const parsed = document.createElement("template")
                            parsed.innerHTML = html
                            root.appendChild(parsed.content)
                        }
                    }
                    placed.set(id, box)
                }
                p.after(box)
            }
        }

        const onMessage = (event: MessageEvent) => {
            if (event.data?.type !== MESSAGE) return
            for (const iframe of Array.from(document.querySelectorAll<HTMLIFrameElement>("iframe[data-embed-frame]"))) {
                if (iframe.contentWindow === event.source && Number(event.data.height) > 0) iframe.style.height = `${Math.ceil(event.data.height)}px`
            }
        }

        place()
        // Framer can render the text again (a language switch, a late load): place any new markers.
        let pending = 0
        const observer = new MutationObserver(() => {
            cancelAnimationFrame(pending)
            pending = requestAnimationFrame(place)
        })
        observer.observe(document.body, { childList: true, subtree: true })
        window.addEventListener("message", onMessage)
        return () => {
            observer.disconnect()
            cancelAnimationFrame(pending)
            window.removeEventListener("message", onMessage)
            for (const box of placed.values()) box.remove()
            for (const p of Array.from(document.querySelectorAll<HTMLElement>("p[data-embed-placed]"))) {
                delete p.dataset.embedPlaced
                p.style.display = ""
            }
        }
    }, [embeds, spacing, onCanvas])

    if (onCanvas) {
        return (
            <div style={hint}>
                Blog embeds: {entries.size} for this post. On the site, each appears at its ⟦embed:…⟧ line in the text.
            </div>
        )
    }

    // Embeds without scripts, in the server's HTML for search engines, hidden until placed.
    return (
        <div ref={ref} hidden aria-hidden="true" data-blog-embeds="">
            <style dangerouslySetInnerHTML={{ __html: headingCss(h2, h3) }} />
            {Array.from(entries)
                .filter(([, html]) => !hasScript(html))
                .map(([id, html]) => (
                    <div key={id} data-embed-source={id} dangerouslySetInnerHTML={{ __html: html }} />
                ))}
        </div>
    )
}

// Heading sizes for the post's text: the rich text placed before this component. Smaller on tablets
// and phones, at the site's breakpoints (Tablet below 1200px, Phone below 810px).
function headingCss(h2: number, h3: number) {
    const rich = `[data-framer-component-type="RichTextContainer"]`
    const text = `${rich}:has(~ * [data-blog-embeds])`
    // The text's frame and the one around it have a fixed width that's wider than a phone.
    const fit = `*:has(> ${rich} ~ * [data-blog-embeds]),*:has(> * > ${rich} ~ * [data-blog-embeds]){max-width:100%!important}`
    // Numbered lists: the site's custom code draws a big solid red circle for each number; in an
    // article a small, light one reads better.
    const li = `${text} ol.framer-text > li.framer-text:not(:has(h1,h2,h3,h4,h5,h6))`
    const lists =
        `${text} ol.framer-text{gap:14px}` +
        `${li}{padding-left:38px!important;min-height:0}` +
        `${li}::before{width:24px;height:24px;top:4px;background:#FBE8E6;color:#D73E33;font-size:13px;font-weight:600;line-height:1}`
    const sizes = (a: number, b: number) =>
        `${text} h2{--framer-font-size:${a}px!important;--framer-line-height:1.35!important}` +
        `${text} h3{--framer-font-size:${b}px!important;--framer-line-height:1.4!important}`
    // Sized in em, so the logo follows the heading's size on tablets and phones.
    const logos =
        `${text} h2[data-tool-logo]::before{content:"";display:inline-block;box-sizing:border-box;width:1.2em;height:1.2em;` +
        `margin:-0.1em 0.35em 0 0;vertical-align:middle;border:1px solid rgba(0,0,0,.1);border-radius:.25em;` +
        `background:#fff var(--tool-logo) center/contain no-repeat}`
    return (
        fit +
        lists +
        logos +
        sizes(h2, h3) +
        `@media (max-width:1199px){${sizes(Math.round(h2 * 0.89), Math.round(h3 * 0.89))}}` +
        `@media (max-width:809px){${sizes(Math.round(h2 * 0.72), Math.round(h3 * 0.78))}}`
    )
}

function parse(text: string) {
    const out = new Map<string, string>()
    for (const m of String(text ?? "").matchAll(BLOCK)) out.set(m[1], m[2])
    return out
}

function hasScript(html: string) {
    return /<script\b/i.test(html)
}

// An embed with scripts in its own sandboxed frame: it can't read the page or its cookies. It
// reports its height so the frame fits it, and loads when it scrolls near.
function frame(id: string, html: string) {
    const iframe = document.createElement("iframe")
    iframe.dataset.embedFrame = id
    iframe.title = "Embedded content"
    iframe.loading = "lazy"
    iframe.setAttribute("sandbox", "allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation")
    iframe.style.cssText = "display:block;width:100%;height:200px;border:0;background:transparent"
    iframe.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<base href="${window.location.origin}/" target="_top">
<style>html,body{margin:0;padding:0;background:transparent}body{display:flow-root;overflow:hidden}</style>
</head><body>${html}
<script>(function(){var last=0;function send(){var h=Math.ceil(document.body.getBoundingClientRect().height);if(h!==last){last=h;parent.postMessage({type:${JSON.stringify(MESSAGE)},height:h},"*")}}
new ResizeObserver(send).observe(document.body);window.addEventListener("load",send);send()})()</script>
</body></html>`
    return iframe
}

const hint: React.CSSProperties = {
    font: "12px/1.4 system-ui, sans-serif",
    color: "#888",
    padding: 12,
    border: "1px dashed #ccc",
    borderRadius: 8,
    textAlign: "center",
}

addPropertyControls(BlogEmbeds, {
    embeds: {
        type: ControlType.String,
        title: "Embeds",
        displayTextArea: true,
        defaultValue: "",
        description: "Connect to the post's Embeds field.",
    },
    spacing: { type: ControlType.Number, title: "Spacing", defaultValue: 24, min: 0, max: 120, step: 4, unit: "px" },
    h2: { type: ControlType.Number, title: "H2 size", defaultValue: 36, min: 16, max: 64, step: 1, unit: "px", description: "Desktop size of the post's H2 headings; smaller on tablets and phones." },
    h3: { type: ControlType.Number, title: "H3 size", defaultValue: 28, min: 14, max: 48, step: 1, unit: "px" },
})
