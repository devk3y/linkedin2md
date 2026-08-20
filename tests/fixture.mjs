/**
 * A cut-down copy of the markup LinkedIn renders for a profile: anchor divs per
 * card, every string duplicated into a screen-reader span, grouped roles nested
 * in a sub-component list, and descriptions inside .inline-show-more-text.
 */

/** Visible text plus the screen-reader duplicate LinkedIn always emits. */
const dual = (text) =>
  `<span aria-hidden="true">${text}</span><span class="visually-hidden">${text}</span>`;

const card = (id, title, body) => `
  <section class="artdeco-card">
    <div id="${id}" class="pv-profile-card__anchor"></div>
    <div class="pvs-header__container"><h2 class="pvs-header__title">${dual(title)}</h2></div>
    ${body}
  </section>`;

const role = (href, title, subtitle, meta) => `
  <a class="optional-action-target-wrapper" href="${href}">
    <div class="hoverable-link-text t-bold">${dual(title)}</div>
    ${subtitle ? `<span class="t-14 t-normal">${dual(subtitle)}</span>` : ''}
    ${meta.map((m) => `<span class="t-14 t-normal t-black--light">${dual(m)}</span>`).join('')}
  </a>`;

const description = (html) => `
  <div class="pvs-entity__sub-components">
    <ul>
      <li class="pvs-list__item--with-top-padding">
        <div class="inline-show-more-text inline-show-more-text--is-collapsed">
          <span aria-hidden="true">${html}</span><span class="visually-hidden">${html}</span>
        </div>
      </li>
    </ul>
  </div>`;

export const PROFILE_URL = 'https://www.linkedin.com/in/ada-lovelace/';

/**
 * About text as LinkedIn stores it now: real newlines inside one white-space:pre
 * span, blank lines between paragraphs, and a bulleted run of short lines.
 */
export const BARE_ABOUT = `Mathematician and writer with 14+ years on the Analytical Engine.

Notes and tools:
✔ Bernoulli numbers
✔ Punched cards

Reach me at ada@example.com`;

/**
 * The same profile as rendered without the things the scraper used to require:
 * no <main>, no anchor ids, cards are plain divs, and a top card whose classes
 * are all generated, so the headline and location have to be found by position.
 */
export const BARE_PROFILE_HTML = `
<body>
  <div class="scaffold-layout__main">
    <div class="artdeco-card">
      <h1 class="_1kPxT">Ada Lovelace</h1>
      <span class="_2fJqe">they/them</span>
      <div class="_9dQwx">Analytical Engine Programmer</div>
      <div class="_3zBcv">London, England</div>
    </div>
    <div class="artdeco-card">
      <div class="pvs-header__container"><h2 class="pvs-header__title">${dual('About')}</h2></div>
      <div class="_4kQxs full-width t-14">
        <span class="visually-hidden">${BARE_ABOUT}</span>
        <span aria-hidden="true" class="tvm-parent-container"><span class="white-space-pre">${BARE_ABOUT}</span><button aria-expanded="false" class="inline-show-more-text__button link"><span class="white-space-pre">…</span>more</button></span>
      </div>
    </div>
    <div class="artdeco-card">
      <div class="pvs-header__container"><h2 class="pvs-header__title">${dual('Experience')}</h2></div>
      <ul>
        <li class="artdeco-list__item">
          <div class="display-flex flex-column full-width">
            ${role('/company/babbage/', 'Senior Analytical Engine Programmer', 'Babbage &amp; Co. · Full-time', ['Jan 1840 - Present'])}
          </div>
        </li>
      </ul>
    </div>
    <div class="artdeco-card">
      <div class="pvs-header__container"><h2 class="pvs-header__title">${dual('Licenses & certifications')}</h2></div>
      <ul>
        <li class="artdeco-list__item">
          <div class="display-flex flex-column full-width">
            ${role('/company/babbage/', 'Certified Engine Operator', 'Babbage &amp; Co.', ['Issued Mar 1841'])}
          </div>
        </li>
      </ul>
    </div>
  </div>
</body>`;

export const PROFILE_HTML = `
<body class="render-mode-BIGPIPE">
  <main class="scaffold-layout__main">
    <section class="artdeco-card pv-top-card">
      <div class="pv-top-card__photo-wrapper">
        <img class="pv-top-card-profile-picture__image" alt="Ada Lovelace #OPEN_TO_WORK"
             src="https://media.licdn.com/dms/image/v2/D4E03/profile-displayphoto/0?e=1234&amp;v=beta&amp;t=sig" />
      </div>
      <div class="ph5 pb5">
        <div class="mt2 relative">
          <h1 class="inline t-24 v-align-middle break-words">Ada Lovelace</h1>
          <span class="text-body-small v-align-middle break-words t-black--light">(she/her)</span>
          <div class="text-body-medium break-words">Analytical Engine Programmer at Babbage &amp; Co.</div>
          <div class="pv-text-details__left-panel">
            <span class="text-body-small inline t-black--light break-words">London, England, United Kingdom</span>
          </div>
          <ul class="pv-top-card--list">
            <li><span class="t-bold">${dual('500+ connections')}</span></li>
            <li><span class="t-bold">${dual('1,204 followers')}</span></li>
          </ul>
        </div>
        <ul class="pv-text-details__right-panel">
          <li class="pv-text-details__right-panel-item">
            <a href="/company/babbage/?trk=public_profile">
              <div class="hoverable-link-text">${dual('Babbage &amp; Co.')}</div>
            </a>
          </li>
          <li class="pv-text-details__right-panel-item">
            <a href="/school/university-of-london/">
              <div class="hoverable-link-text">${dual('University of London')}</div>
            </a>
          </li>
        </ul>
        <div class="pv-open-to-carousel-card">
          <div class="pv-open-to-carousel-card__headline">${dual('Open to work')}</div>
          <div class="t-14 t-black--light">${dual('Programmer roles · See all details')}</div>
          <button class="artdeco-button">${dual('Show details')}</button>
        </div>
      </div>
    </section>

    ${card(
      'about',
      'About',
      `<div class="display-flex ph5 pv3">
         <div class="inline-show-more-text inline-show-more-text--is-collapsed">
           <span aria-hidden="true">Mathematician and writer.<br>Author of the first published algorithm.</span>
           <span class="visually-hidden">Mathematician and writer. Author of the first published algorithm.</span>
         </div>
       </div>
       <div class="pvs-list__outer-container">
         <ul>
           <li class="pvs-list__item--one-column">
             <div class="t-bold">${dual('Top skills')}</div>
             <div class="t-14 t-black--light">${dual('Mathematics · Algorithms')}</div>
           </li>
         </ul>
       </div>`,
    )}

    ${card(
      'experience',
      'Experience',
      `<div class="pvs-list__outer-container">
        <ul>
          <li class="artdeco-list__item pvs-list__item--line-separated">
            <div class="display-flex flex-column full-width">
              ${role(
                'https://www.linkedin.com/company/babbage/?trk=public_profile',
                'Senior Analytical Engine Programmer',
                'Babbage &amp; Co. · Full-time',
                ['Jan 1840 - Present · 8 yrs 7 mos', 'London, England · Hybrid'],
              )}
              ${description('Wrote the first published algorithm.<br>Maintained the engine notes.')}
              <div class="pvs-entity__sub-components">
                <ul>
                  <li>
                    <div class="display-flex align-items-center t-14">
                      <span aria-hidden="true"><strong>Skills:</strong> Mathematics · Algorithms</span>
                      <span class="visually-hidden">Skills: Mathematics · Algorithms</span>
                    </div>
                  </li>
                </ul>
              </div>
            </div>
          </li>

          <li class="artdeco-list__item pvs-list__item--line-separated">
            <div class="display-flex flex-column full-width">
              ${role('https://www.linkedin.com/company/analytical-engines/', 'Analytical Engines Ltd', 'Full-time', ['2 yrs 3 mos'])}
              <div class="pvs-entity__sub-components">
                <ul>
                  <li>
                    <div class="display-flex flex-column full-width">
                      ${role('https://www.linkedin.com/company/analytical-engines/', 'Lead Programmer', null, ['Mar 1843 - Dec 1844 · 1 yr 10 mos', 'London, England'])}
                      ${description('Led the note-taking effort.')}
                    </div>
                  </li>
                  <li>
                    <div class="display-flex flex-column full-width">
                      ${role('https://www.linkedin.com/company/analytical-engines/', 'Junior Programmer', null, ['Oct 1842 - Feb 1843 · 5 mos'])}
                    </div>
                  </li>
                </ul>
              </div>
            </div>
          </li>
        </ul>
      </div>`,
    )}

    ${card(
      'education',
      'Education',
      `<ul>
        <li class="artdeco-list__item">
          <div class="display-flex flex-column full-width">
            ${role('https://www.linkedin.com/school/university-of-london/', 'University of London', "Bachelor's degree, Mathematics", ['1830 - 1834'])}
          </div>
        </li>
      </ul>`,
    )}

    ${card(
      'skills',
      'Skills',
      `<ul>
        <li class="artdeco-list__item">
          <div class="display-flex flex-column full-width">
            <a href="/search/results/all/?keywords=Algorithms"><div class="hoverable-link-text t-bold">${dual('Algorithms')}</div></a>
          </div>
        </li>
        <li class="artdeco-list__item">
          <div class="display-flex flex-column full-width">
            <a href="/search/results/all/?keywords=Mathematics"><div class="hoverable-link-text t-bold">${dual('Mathematics')}</div></a>
          </div>
        </li>
      </ul>`,
    )}

    <section class="artdeco-card">
      <div id="ember1234" class="pv-profile-card__anchor"></div>
      <div class="pvs-header__container"><h2>${dual('People also viewed')}</h2></div>
      <ul><li class="artdeco-list__item">${dual('Charles Babbage')}</li></ul>
    </section>
  </main>
</body>`;
