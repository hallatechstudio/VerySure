import React, { useEffect, useRef, useState } from "react";
import { Auth } from "../Auth";
import { Brand, C, Icon } from "../theme";

const benefits = [
  [
    "scan-outline",
    "A clearer first impression.",
    "Scan a product's QR code to check the information connected to it. Start with the record, before you make your decision.",
  ],
  [
    "document-text-outline",
    "The details that matter.",
    "Explore registered product details, ingredients, pack sizes and batch dates, all brought together in one place.",
  ],
  [
    "chatbubbles-outline",
    "A way to follow up.",
    "Ask a product question or report a concern with a picture. Keep track of updates without losing the conversation.",
  ],
];
const steps = [
  [
    "Find the QR.",
    "Look for the product's QR code and open the scanner in the Verysure mobile app.",
  ],
  [
    "Check the record.",
    "See whether the code matches a registered record. Review the product details and batch information returned.",
  ],
  [
    "Take your next step.",
    "Save the check in your history, ask a question or report something that doesn't look right.",
  ],
];
const questions = [
  [
    "What is Verysure?",
    "Verysure connects QR codes with registered product information, helping you check product records and follow up on concerns about the things you buy.",
  ],
  [
    "Where do I scan a product?",
    "QR scanning is available in the mobile app. This website introduces Verysure and provides access to the business workspace.",
  ],
  [
    "Does it cost anything to scan?",
    "Standard QR verification is free. You do not need a wallet balance to make a normal product check.",
  ],
  [
    "What if a code is not recognised?",
    "An unknown result means Verysure cannot confirm that code against an available registered record. It does not, by itself, prove that a product is counterfeit. You can submit a report if you have a concern.",
  ],
  [
    "Does a matching QR guarantee the item is safe?",
    "A match connects the scanned code to a registered record. It cannot establish the physical condition of the item or prevent a printed code from being copied. Check the packaging and expiry information too.",
  ],
  [
    "How do I access an existing account?",
    "Choose Sign in and enter your email or phone and password. Your account opens the workspace you have access to. Everyday product checks use the mobile app.",
  ],
];

export function Landing() {
  const [mode, setMode] = useState<"login" | "register" | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    page.current?.scrollTo({ top: 0 });
    if (mode) heading.current?.focus({ preventScroll: true });
  }, [mode]);
  function signIn() {
    setMode("login");
    page.current?.scrollTo({ top: 0 });
  }
  return (
    <div className="vs-site" ref={page}>
      <style>{styles}</style>
      <a className="vs-skip" href="#main-content">
        Skip to content
      </a>
      <header className="vs-header">
        <a
          className="vs-brand"
          href="#main-content"
          onClick={() => setMode(null)}
          aria-label="Verysure home"
        >
          <Brand />
        </a>
        {mode ? (
          <button className="vs-text-link" onClick={() => setMode(null)}>
            ← Back to Verysure
          </button>
        ) : (
          <>
            <nav aria-label="Main navigation">
              <a href="#why-verysure">Why Verysure</a>
              <a href="#how-it-works">How it works</a>
              <a href="#questions">Questions</a>
            </nav>
            <button className="vs-button vs-button-small" onClick={signIn}>
              Sign in <span aria-hidden="true">↗</span>
            </button>
          </>
        )}
      </header>
      {mode ? (
        <main id="main-content" className="vs-auth">
          <div className="vs-auth-intro">
            <span className="vs-eyebrow">WELCOME TO VERYSURE</span>
            <h1 ref={heading} tabIndex={-1}>
              {mode === "register"
                ? "Put your products in the picture."
                : "Your workspace. A little closer."}
            </h1>
            <p>
              {mode === "register"
                ? "Create a business account and submit your company information for review. Product and QR tools become available after approval."
                : "Sign in with your account details. We'll take you straight to the workspace you have access to."}
            </p>
            <div className="vs-access-note">
              <Icon name="lock-closed-outline" size={23} color={C.green} />
              <p>
                Your account permissions determine what you can view and manage.
              </p>
            </div>
          </div>
          <div className="vs-auth-card">
            <Auth
              key={mode}
              dashboard
              initialStep={mode}
              onBack={() => setMode(null)}
            />
          </div>
        </main>
      ) : (
        <main id="main-content">
          <section className="vs-wrap vs-hero" aria-labelledby="hero-title">
            <div className="vs-hero-copy">
              <span className="vs-eyebrow">
                <span className="vs-dot" /> A LITTLE CHECK. MORE CLARITY.
              </span>
              <h1 id="hero-title">
                Good choices
                <br />
                start with
                <br />
                <em>a little certainty.</em>
              </h1>
              <p className="vs-lead">
                There's more to a product than its packaging. Discover the
                information behind the QR code, check the details and shop with
                a clearer picture.
              </p>
              <div className="vs-actions">
                <a className="vs-button" href="#how-it-works">
                  Discover how it works <span aria-hidden="true">↗</span>
                </a>
                <a className="vs-text-link" href="#product-preview">
                  See a product preview <span aria-hidden="true">↓</span>
                </a>
              </div>
              <div className="vs-hero-note">
                <span className="vs-note-icon">
                  <Icon name="scan-outline" size={19} color={C.green} />
                </span>
                <p>
                  One QR scan. Useful product information.
                  <br />
                  <strong>Standard verification is always free.</strong>
                </p>
              </div>
            </div>
            <div
              className="vs-showcase"
              id="product-preview"
              aria-label="Illustrative product record"
            >
              <div className="vs-showcase-bar">
                <span>
                  <span className="vs-dot" /> THE PRODUCT, IN FOCUS
                </span>
                <span className="vs-example">ILLUSTRATION</span>
              </div>
              <div className="vs-product-art">
                <span className="vs-art-word" aria-hidden="true">
                  Clarity.
                </span>
                <div className="vs-orbit" aria-hidden="true" />
                <div className="vs-bottle" aria-hidden="true">
                  <div className="vs-cap" />
                  <div className="vs-neck" />
                  <div className="vs-bottle-body">
                    <div className="vs-bottle-label">
                      <span>THE EVERYDAY COLLECTION</span>
                      <strong>
                        Pure.
                        <br />
                        Simple.
                        <br />
                        Water.
                      </strong>
                      <span>500 ml · SAMPLE PRODUCT</span>
                    </div>
                    <div className="vs-bottle-ridge" />
                  </div>
                </div>
                <div className="vs-floating-note">
                  <Icon name="layers-outline" size={21} color={C.green} />
                  <span>
                    One product.
                    <br />
                    <strong>A clearer record.</strong>
                  </span>
                </div>
                <div className="vs-qr-tile">
                  <Icon name="qr-code-outline" size={49} color={C.green} />
                  <span>LOOK BEYOND THE LABEL</span>
                </div>
              </div>
              <div className="vs-record">
                <div className="vs-record-title">
                  <div>
                    <span className="vs-kicker">PRODUCT PREVIEW</span>
                    <h2>Everyday bottled water</h2>
                  </div>
                  <span className="vs-record-icon">
                    <Icon name="cube-outline" size={24} color={C.green} />
                  </span>
                </div>
                <dl>
                  <div>
                    <dt>Pack size</dt>
                    <dd>500 ml</dd>
                  </div>
                  <div>
                    <dt>Origin</dt>
                    <dd>Nigeria</dd>
                  </div>
                  <div>
                    <dt>Declared ingredient</dt>
                    <dd>Water</dd>
                  </div>
                  <div>
                    <dt>Batch details</dt>
                    <dd>Production & expiry dates</dd>
                  </div>
                </dl>
                <p className="vs-preview-note">
                  Example only. Actual results depend on the code and its
                  registered record.
                </p>
              </div>
            </div>
          </section>
          <div className="vs-value-strip">
            <div className="vs-wrap">
              <span>LESS GUESSWORK. MORE INFORMATION.</span>
              <p>
                Scan the code <i>·</i> Explore the details <i>·</i> Know your
                next step
              </p>
            </div>
          </div>
          <section
            className="vs-wrap vs-section"
            id="why-verysure"
            aria-labelledby="why-title"
          >
            <div className="vs-section-heading">
              <div>
                <span className="vs-eyebrow">
                  SMALL CHECKS. EVERYDAY CONFIDENCE.
                </span>
                <h2 id="why-title">
                  A better way to know
                  <br />
                  what's in your hands.
                </h2>
              </div>
              <p>
                For the things you pick up every day, a little more information
                can make a meaningful difference.
              </p>
            </div>
            <div className="vs-benefit-grid">
              {benefits.map(([icon, title, text], index) => (
                <article key={title}>
                  <div className="vs-benefit-top">
                    <span className="vs-feature-icon">
                      <Icon name={icon} size={26} color={C.green} />
                    </span>
                    <span className="vs-index">0{index + 1}</span>
                  </div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </section>
          <section
            className="vs-process"
            id="how-it-works"
            aria-labelledby="process-title"
          >
            <div className="vs-wrap vs-section">
              <div className="vs-section-heading">
                <div>
                  <span className="vs-eyebrow">FROM QUESTION TO CLARITY</span>
                  <h2 id="process-title">
                    Three simple steps.
                    <br />A more informed choice.
                  </h2>
                </div>
                <p>
                  Use the mobile app wherever you shop. Your product checks stay
                  in your history, ready when you need them.
                </p>
              </div>
              <div className="vs-step-grid">
                {steps.map(([title, text], index) => (
                  <article key={title}>
                    <span className="vs-step-number">0{index + 1}</span>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </article>
                ))}
              </div>
              <div className="vs-mobile-note">
                <Icon name="phone-portrait-outline" size={23} color="#D2E4D3" />
                <p>
                  QR scanning happens in the mobile app. This website is your
                  introduction to Verysure and the gateway to your business
                  workspace.
                </p>
              </div>
            </div>
          </section>
          <section
            className="vs-wrap vs-section vs-details"
            aria-labelledby="details-title"
          >
            <div className="vs-details-copy">
              <span className="vs-eyebrow">BEHIND EVERY LABEL</span>
              <h2 id="details-title">
                The small details
                <br />
                deserve a closer look.
              </h2>
              <p>
                From ingredients to batch dates, Verysure brings registered
                product information together. Spend less time searching and more
                time understanding what you're checking.
              </p>
              <a className="vs-text-link" href="#product-preview">
                Explore the example <span aria-hidden="true">↗</span>
              </a>
            </div>
            <div className="vs-detail-list">
              {[
                [
                  "list-outline",
                  "Product & ingredients",
                  "Check the product name, pack size and declared ingredients where supplied.",
                ],
                [
                  "calendar-outline",
                  "Batch & expiry information",
                  "Find the production and expiry dates linked to the registered batch.",
                ],
                [
                  "images-outline",
                  "Reference pictures",
                  "View the product and packaging pictures supplied with the record.",
                ],
                [
                  "flag-outline",
                  "Questions & concerns",
                  "Send an enquiry or share a report with a picture when something looks unusual.",
                ],
              ].map(([icon, title, text]) => (
                <article key={title}>
                  <span className="vs-feature-icon">
                    <Icon name={icon} size={23} color={C.green} />
                  </span>
                  <div>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </article>
              ))}
            </div>
          </section>
          <section
            className="vs-wrap vs-section vs-faq"
            id="questions"
            aria-labelledby="faq-title"
          >
            <div>
              <span className="vs-eyebrow">GOOD QUESTIONS</span>
              <h2 id="faq-title">
                A little more
                <br />
                about Verysure.
              </h2>
              <p>
                What to expect from a product check, and how to get started.
              </p>
            </div>
            <div className="vs-faq-list">
              {questions.map(([question, answer]) => (
                <details key={question}>
                  <summary>
                    {question}
                    <span aria-hidden="true">+</span>
                  </summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </section>
          <section className="vs-wrap vs-business">
            <div>
              <span className="vs-eyebrow">FOR YOUR BUSINESS</span>
              <h2>
                Give your products
                <br />a story people can check.
              </h2>
              <p>
                Bring product information, QR records and customer conversations
                into one workspace.
              </p>
            </div>
            <div className="vs-business-actions">
              <button className="vs-button" onClick={() => setMode("register")}>
                Register your business <span aria-hidden="true">↗</span>
              </button>
              <button className="vs-text-link" onClick={signIn}>
                Already have an account? Sign in
              </button>
            </div>
          </section>
        </main>
      )}
      <footer className="vs-footer vs-wrap">
        <Brand />
        <p>
          Verify before you buy.
          <br />A little check goes a long way.
        </p>
        <div>
          <button className="vs-text-link" onClick={signIn}>
            Sign in <span aria-hidden="true">↗</span>
          </button>
          <a className="vs-text-link" href="/privacy.html">Privacy policy</a>
          <a className="vs-text-link" href="/terms.html">Terms and conditions</a>
          <small>Product information. Everyday clarity.</small>
        </div>
      </footer>
    </div>
  );
}

const styles = `
.vs-site{height:100%;width:100%;min-width:0;flex:1;overflow-y:auto;background:#FAF7F1;color:#210C02;font-family:SpaceGrotesk_400Regular,Arial,sans-serif;font-size:15px;line-height:1.7;scroll-behavior:smooth}
.vs-site *{box-sizing:border-box}.vs-site h1,.vs-site h2,.vs-site h3,.vs-site p{margin:0}.vs-site h1,.vs-site h2,.vs-site h3{font-family:SpaceGrotesk_700Bold,Arial,sans-serif;line-height:1.12;letter-spacing:-1.6px}.vs-site h2{font-size:43px}.vs-site h3{font-size:23px;letter-spacing:-.7px}.vs-site p{color:#756F64}.vs-site button,.vs-site a{font-family:inherit}.vs-site a{color:inherit;text-decoration:none}.vs-site button{cursor:pointer}.vs-site button:focus-visible,.vs-site a:focus-visible,.vs-site summary:focus-visible{outline:3px solid #24764D;outline-offset:5px}.vs-wrap{max-width:1256px;width:100%;margin:0 auto;padding-inline:48px}.vs-header{max-width:1400px;display:flex;align-items:center;justify-content:space-between;gap:30px;margin:auto;padding:27px 48px;border-bottom:1px solid #E8E1D7}.vs-brand{flex-shrink:0}.vs-header nav{display:flex;gap:32px;font-size:13px;color:#635C50}.vs-header nav a:hover{color:#24764D}.vs-button{display:inline-flex;align-items:center;justify-content:center;gap:24px;min-height:54px;border:1px solid #C42121;background:#C42121;color:#fff!important;padding:15px 24px;border-radius:10px;font-size:13px;font-weight:600;line-height:1.5;transition:background .15s}.vs-button:hover{background:#A81D1D}.vs-button-small{min-height:43px;padding:10px 22px}.vs-text-link{display:inline-flex;align-items:center;gap:12px;border:0;background:transparent;padding:0;font-size:12px;color:#2F543E;font-weight:600;text-align:left}.vs-text-link:hover{color:#C42121}.vs-eyebrow{display:inline-flex;align-items:center;gap:9px;color:#376346;font-family:SpaceGrotesk_600SemiBold,Arial,sans-serif;font-size:9px;letter-spacing:2px;line-height:1.8}.vs-dot{display:inline-block;width:6px;height:6px;flex-shrink:0;border-radius:50%;background:#397F51}
.vs-hero{display:grid;grid-template-columns:1.05fr 1fr;gap:75px;align-items:center;padding-top:74px;padding-bottom:80px}.vs-hero h1{font-size:68px;line-height:1.04;letter-spacing:-3.8px;margin:23px 0 25px}.vs-hero em{color:#2F6444;font-style:normal}.vs-lead{font-size:16px;max-width:460px;line-height:1.9}.vs-actions{display:flex;align-items:center;flex-wrap:wrap;gap:22px;margin-top:30px}.vs-hero-note{display:flex;align-items:center;gap:13px;margin-top:31px}.vs-note-icon{display:flex;align-items:center;justify-content:center;width:38px;height:38px;border:1px solid #D9DFCF;border-radius:50%}.vs-hero-note p{font-size:10px;line-height:1.8}.vs-hero-note strong{font-weight:500;color:#376346}.vs-showcase{border-radius:22px;overflow:hidden;background:#F2F1E7;border:1px solid #DBDFD0;box-shadow:0 18px 55px #224C3010;scroll-margin-top:25px}.vs-showcase-bar{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:16px 21px;background:#EEF0E4;color:#466044;font-size:8px;letter-spacing:1.2px}.vs-showcase-bar>span:first-child{display:flex;align-items:center;gap:7px}.vs-example{font-size:7px;letter-spacing:1px;border:1px solid #CED7C1;padding:3px 8px;border-radius:20px}.vs-product-art{position:relative;height:315px;overflow:hidden;background:radial-gradient(ellipse at 50% 75%,#DAE4C6 0,#E7EAD7 55%,#EEF0E2 100%)}.vs-art-word{position:absolute;left:18px;top:10px;font-family:Georgia,serif;font-style:italic;font-size:100px;letter-spacing:-5px;color:#D2DDC4;line-height:1.1}.vs-orbit{width:245px;height:245px;border:1px solid #D0DBC1;border-radius:50%;position:absolute;left:calc(50% - 122px);top:34px}.vs-orbit:after{content:'';position:absolute;inset:19px;border:1px solid #D0DBC1;border-radius:50%}.vs-bottle{position:absolute;left:calc(50% - 54px);top:36px;width:108px;height:254px;transform:rotate(-11deg);filter:drop-shadow(16px 16px 10px #34503622)}.vs-cap{width:40px;height:20px;margin:auto;background:repeating-linear-gradient(90deg,#356147 0 3px,#477857 3px 5px);border-radius:5px 5px 2px 2px}.vs-neck{width:33px;height:23px;border-inline:1px solid #C1CEB4;background:#F2F7E8E6;margin:auto}.vs-bottle-body{height:209px;border:1px solid #BFCEAF;background:linear-gradient(90deg,#D6E3C7C9,#FAFDEE 42%,#DBE9CCB8);border-radius:29px 29px 18px 18px;position:relative}.vs-bottle-label{position:absolute;left:-1px;right:-1px;top:48px;display:flex;flex-direction:column;gap:8px;background:#F9F8EF;padding:13px 11px;color:#315B40;border-block:1px solid #E1E3D4}.vs-bottle-label>span{font-size:5px;letter-spacing:.8px}.vs-bottle-label strong{font-family:SpaceGrotesk_700Bold,Arial;font-size:25px;line-height:.95;letter-spacing:-1px}.vs-bottle-ridge{position:absolute;bottom:12px;left:8px;right:8px;height:17px;border-block:1px solid #CBDBC0;border-radius:7px}.vs-floating-note{position:absolute;left:19px;bottom:29px;display:flex;gap:9px;align-items:center;padding:10px 13px;border:1px solid #E2E7D6;background:#FAF9F0E6;backdrop-filter:blur(8px);border-radius:10px;box-shadow:0 5px 20px #34503608;font-size:9px;color:#5F6E55;line-height:1.6}.vs-floating-note strong{font-weight:500;color:#315B40}.vs-qr-tile{position:absolute;right:23px;top:145px;display:flex;align-items:center;flex-direction:column;gap:6px;transform:rotate(7deg);background:#FAF8F0;border:1px solid #D8DFC9;padding:12px 10px;border-radius:11px;box-shadow:0 6px 15px #3450360A}.vs-qr-tile>span{font-size:5px;letter-spacing:.6px}.vs-record{padding:23px;background:#FDFBF5}.vs-record-title{display:flex;align-items:center;justify-content:space-between;gap:15px}.vs-kicker{font-size:8px;letter-spacing:1.5px;color:#8D8D7A}.vs-record h2{font-size:20px;letter-spacing:-.7px;margin-top:3px}.vs-record-icon{display:flex;align-items:center;justify-content:center;border-radius:50%;background:#ECF0E4;width:42px;height:42px;flex-shrink:0}.vs-record dl{margin:15px 0 0}.vs-record dl>div{display:flex;align-items:baseline;justify-content:space-between;gap:15px;padding:8px 0;border-bottom:1px solid #ECE7DA;font-size:10px}.vs-record dt{color:#817C6E}.vs-record dd{margin:0;text-align:right;color:#3A4433}.vs-preview-note{font-size:8px;line-height:1.7;margin-top:13px!important;max-width:330px}
.vs-value-strip{background:#F0EEE3;border-block:1px solid #E3DECF}.vs-value-strip>.vs-wrap{padding-block:22px;display:flex;align-items:center;justify-content:space-between;gap:20px}.vs-value-strip span{font-size:8px;letter-spacing:1.8px;color:#8C8473}.vs-value-strip p{font-size:12px;color:#4C5640}.vs-value-strip i{font-style:normal;padding-inline:17px;color:#939D81}.vs-section{padding-top:87px;padding-bottom:87px;scroll-margin-top:20px}.vs-section-heading{display:flex;justify-content:space-between;align-items:flex-end;gap:45px;margin-bottom:40px}.vs-section-heading h2{margin-top:17px}.vs-section-heading>p{max-width:325px;font-size:13px;line-height:1.9}.vs-benefit-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:28px}.vs-benefit-grid article{padding:29px 0 5px;border-top:1px solid #DADACB}.vs-benefit-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:26px}.vs-feature-icon{display:flex;align-items:center;justify-content:center;width:47px;height:47px;border-radius:12px;background:#ECEFE2;flex-shrink:0}.vs-index{font-size:10px;letter-spacing:2px;color:#9B9887}.vs-benefit-grid h3{font-size:22px;line-height:1.25;max-width:240px}.vs-benefit-grid p{font-size:13px;margin-top:15px;line-height:1.95}
.vs-process{background:#183E2C;color:#F7F5E8;position:relative}.vs-process .vs-eyebrow{color:#B6C9AA}.vs-process .vs-section-heading>p{color:#BDCABD}.vs-step-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:42px}.vs-step-number{display:flex;width:41px;height:41px;align-items:center;justify-content:center;border:1px solid #52705B;color:#D1DFC5;font-size:11px;border-radius:50%;margin-bottom:24px}.vs-step-grid h3{font-size:23px;color:#F7F5E8}.vs-step-grid p{font-size:13px;color:#BDCBBC;line-height:1.9;margin-top:13px;max-width:300px}.vs-mobile-note{display:flex;align-items:center;gap:14px;border-top:1px solid #3E5E49;margin-top:35px;padding-top:25px}.vs-mobile-note p{font-size:11px;color:#BDCBBC;max-width:760px}.vs-details{display:grid;grid-template-columns:1fr 1fr;gap:90px;border-bottom:1px solid #E8E1D7}.vs-details h2{margin:18px 0 24px}.vs-details-copy>p{font-size:14px;line-height:1.95;max-width:400px}.vs-details-copy>.vs-text-link{margin-top:25px;border-bottom:1px solid #A1B195;padding-bottom:5px}.vs-detail-list{display:flex;flex-direction:column;gap:27px}.vs-detail-list article{display:flex;gap:18px}.vs-detail-list h3{font-size:18px;line-height:1.4}.vs-detail-list p{font-size:12px;margin-top:5px;line-height:1.9}.vs-faq{display:grid;grid-template-columns:1fr 1.35fr;gap:80px}.vs-faq h2{margin:18px 0}.vs-faq>div>p{font-size:13px;max-width:260px}.vs-faq details{border-bottom:1px solid #E0DACB;padding:20px 0}.vs-faq details:first-child{border-top:1px solid #E0DACB}.vs-faq summary{display:flex;justify-content:space-between;align-items:baseline;gap:15px;list-style:none;cursor:pointer;font-size:14px;font-family:SpaceGrotesk_500Medium,Arial}.vs-faq summary::-webkit-details-marker{display:none}.vs-faq summary>span{color:#49704F;font-size:20px;line-height:1}.vs-faq details[open] summary>span{transform:rotate(45deg)}.vs-faq details>p{padding-top:15px;font-size:12px;line-height:1.95}.vs-business{width:calc(100% - 96px);max-width:1160px;margin-bottom:65px;background:#ECEFE2;border:1px solid #DCE2CF;border-radius:18px;padding:42px;display:flex;align-items:center;justify-content:space-between;gap:35px}.vs-business h2{font-size:35px;margin:12px 0 17px}.vs-business p{font-size:12px;max-width:410px}.vs-business-actions{display:flex;align-items:center;flex-direction:column;gap:18px;flex-shrink:0}.vs-business-actions>.vs-text-link{font-size:10px}.vs-footer{border-top:1px solid #E8E1D7;display:flex;justify-content:space-between;align-items:center;gap:25px;padding-block:30px 38px}.vs-footer>p{font-size:11px}.vs-footer>div:last-child{display:flex;align-items:flex-start;flex-direction:column;gap:9px}.vs-footer small{font-size:9px;color:#817C6E}
.vs-auth{max-width:1100px;width:100%;margin:0 auto;display:grid;grid-template-columns:1fr 1fr;align-items:start;gap:70px;padding:65px 35px}.vs-auth-intro{padding-top:30px}.vs-auth-intro h1{font-size:44px;margin:22px 0;outline:none}.vs-auth-intro>p{font-size:14px;line-height:1.9}.vs-access-note{display:flex;align-items:center;gap:15px;background:#ECF0E2;padding:22px;margin-top:28px;border-radius:13px}.vs-access-note>p{font-size:12px}.vs-auth-card{background:#F5F0E7;border:1px solid #E8E1D7;border-radius:20px;overflow:hidden}.vs-skip{position:absolute;left:-9999px}.vs-skip:focus{position:fixed;left:15px;top:15px;padding:10px;background:#FAF7F1;z-index:20}
@media(min-width:1550px){.vs-hero{padding-top:95px;padding-bottom:95px}}
@media(max-width:1050px){.vs-hero{gap:35px}.vs-hero h1{font-size:56px;letter-spacing:-3px}.vs-site h2{font-size:35px}.vs-details{gap:45px}.vs-header nav{gap:20px}.vs-business h2{font-size:30px}.vs-actions{gap:17px}.vs-actions>.vs-text-link{font-size:11px}.vs-faq{gap:40px}.vs-auth{gap:35px}.vs-auth-intro h1{font-size:36px}.vs-record h2{font-size:19px}}
@media(max-width:760px){.vs-wrap{padding-inline:23px}.vs-header{padding:19px 23px;gap:16px;flex-wrap:wrap}.vs-header nav{order:3;width:100%;display:flex;justify-content:space-between;border-top:1px solid #E8E1D7;padding-top:14px;font-size:11px}.vs-header>.vs-button{margin-left:auto}.vs-hero{grid-template-columns:1fr;padding-top:43px;padding-bottom:43px;gap:35px}.vs-hero h1{font-size:55px;letter-spacing:-3px;margin-block:20px 23px}.vs-lead{font-size:14px;max-width:none}.vs-actions{gap:20px}.vs-hero-note{margin-top:24px}.vs-showcase{width:100%;max-width:500px;justify-self:center}.vs-product-art{height:285px}.vs-bottle{top:24px;transform:rotate(-11deg) scale(.92)}.vs-art-word{font-size:90px}.vs-qr-tile{right:20px;top:130px}.vs-floating-note{left:17px;bottom:22px}.vs-value-strip>.vs-wrap{flex-direction:column;align-items:flex-start;gap:7px;padding-block:19px}.vs-value-strip p{font-size:11px}.vs-value-strip i{padding-inline:9px}.vs-section{padding-block:53px}.vs-section-heading{display:block;margin-bottom:31px}.vs-section-heading>p{margin-top:20px;max-width:none}.vs-site h2{font-size:33px;letter-spacing:-1.3px}.vs-record h2{font-size:18px;letter-spacing:-.6px}.vs-benefit-grid{grid-template-columns:1fr;gap:28px}.vs-benefit-grid article{padding-top:23px}.vs-benefit-top{margin-bottom:19px}.vs-benefit-grid h3{max-width:none;font-size:22px}.vs-benefit-grid p{margin-top:10px}.vs-step-grid{grid-template-columns:1fr;gap:29px}.vs-step-grid article{position:relative;padding-left:62px}.vs-step-number{position:absolute;left:0;top:0;margin:0}.vs-step-grid h3{font-size:22px;padding-top:4px}.vs-step-grid p{max-width:none;margin-top:10px}.vs-details,.vs-faq{grid-template-columns:1fr;gap:33px}.vs-details-copy>p,.vs-faq>div>p{max-width:none}.vs-business{width:calc(100% - 46px);padding:27px;flex-direction:column;align-items:flex-start;gap:25px;margin-bottom:40px}.vs-business h2{font-size:30px}.vs-business-actions{align-items:flex-start;width:100%;gap:16px}.vs-footer{flex-wrap:wrap;gap:23px}.vs-footer>p{display:none}.vs-auth{grid-template-columns:1fr;padding:30px 23px;gap:28px}.vs-auth-intro{padding-top:0}.vs-auth-intro h1{font-size:34px}.vs-auth-card{width:100%;max-width:550px;justify-self:center}}
@media(max-width:360px){.vs-hero h1{font-size:46px}.vs-floating-note{font-size:8px;padding:8px}.vs-qr-tile{right:12px}.vs-site .vs-record h2{font-size:16px}.vs-art-word{font-size:78px}}
@media(prefers-reduced-motion:reduce){.vs-site{scroll-behavior:auto}.vs-button{transition:none}}
`;
