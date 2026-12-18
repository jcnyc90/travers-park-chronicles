# NYC public data guide for Travers Park Chronicles (npc)

This is a practical source list for building a believable Jackson Heights neighborhood block and keeping storefront names and dates grounded. The City publishes many useful datasets, but no single one lists every occupant, the exact words painted on a storefront sign, the exact retail bay, and when each occupant was there. Use city records to build the broad roster; check dated photos only where records cannot answer the visible-sign or bay question.

## Best sources for shop names and dates

| Source | What it can contribute | Limits and use |
| --- | --- | --- |
| [DOHMH Restaurant Inspection Results](https://data.cityofnewyork.us/Health/DOHMH-New-York-City-Restaurant-Inspection-Results/43nn-pn8j) | Restaurant and food-service names, addresses, inspection events, and closure/activity clues across time. Already used in the block research. | Covers food establishments, not every shop. An inspection date proves a city record/event, not the exact storefront bay or sign wording. |
| [DCWP Issued Licenses](https://data.cityofnewyork.us/Business/Issued-Licenses/w7w3-xahh) | Licensed business or trade names, license categories, addresses, status, and issuance/expiration dates. Already used in the block research. | Only categories requiring a DCWP license; not a complete business census. A license address does not identify a specific shop window or sign. |
| [DCWP Historical Licenses](https://data.cityofnewyork.us/Business/Historical-Licenses/m4ph-grrm) | Older license records and historical identity leads. | Snapshot/status reference, not a complete history of all businesses or all years. |
| [NYC sidewalk café license/application records](https://data.cityofnewyork.us/browse?tags=sidewalk%20cafe%20license) | A café or restaurant name and dated application/license context where a frontage used a sidewalk café. | Supplemental clue only; café permits do not identify every tenant. Check that a result is an official agency dataset, not a community-created view. |
| [DOB Sign Application Filings](https://data.cityofnewyork.us/Housing-Development/DOB-Sign-Application-Filings/nyis-y4yr) | Address-level applications and technical details for certain regulated building signs; can help date a sign installation or alteration. | The official page reports its data last updated January 3, 2024 despite a stated daily schedule. Treat it as an incomplete/historical lead, not a current sign register. Many ordinary signs may not appear. |
| [DOB building applications and permits](https://www.nyc.gov/site/buildings/dob/building-applications-permits.page) | Building work and permit dates that can help explain façade or storefront changes. | Applications are split across legacy DOB and DOB NOW systems; a general building permit is not proof of tenant identity or sign text. |

## Building identity, location, and historic context

| Source | What it can contribute | Limits and use |
| --- | --- | --- |
| [NYC Building Footprints (BUILDING)](https://data.cityofnewyork.us/City-Government/BUILDING/5zhs-2jue) | Building outlines, BIN, linked tax lot, and sometimes a commonly known building name. This is already used for the block model. | The city says the NAME field is limited and has not been actively maintained since the dataset's original creation. Never infer that a blank name means the building has no name. |
| [PLUTO](https://data.cityofnewyork.us/City-Government/Primary-Land-Use-Tax-Lot-Output-PLUTO-/64uk-42ks) | Parcel address, land use, building/lot attributes and spatial joins; helps organize buildings and use types. | Parcel-scale, not a list of tenants or shop names. |
| [NYC Zoning Tax Lot Database](https://data.cityofnewyork.us/City-Government/NYC-Zoning-Tax-Lot-Database/fdkv-4t4z) | Zoning districts and overlays by tax lot; useful for context and plausible land use. | Zoning does not establish what business actually occupied a space. |
| [LPC landmark and historic-district building database](https://data.cityofnewyork.us/Housing-Development/LPC-Individual-Landmark-and-Historic-District-Buil/7mgd-s57w) and [designation reports](https://www.nyc.gov/site/lpc/designations/designation-reports.page) | Historic building/property names, addresses, construction/style context, historic uses, and sometimes archival storefront descriptions. | Coverage is limited to designated properties/districts. Historic reports describe their research period, not current occupancy. |
| [Digital City Map and street records](https://www.nyc.gov/site/planning/data-maps/open-data/dwn-digital-city-map.page) | Official street lines, street names, and city-map changes. | Use the current DCP source page because some Open Data map layers are paused or archived during format changes. |

## Public-space details for a walkable neighborhood scene

These sources are useful for trees, sidewalks, transportation, parks, and civic objects that a character can notice or interact with. Several are already part of the project’s digital-twin source manifest.

| Source | What it can contribute | Limits and use |
| --- | --- | --- |
| [NYC Street Tree Census](https://data.cityofnewyork.us/Environment/NYC-Tree-Census/uvpi-gqnh) | Tree locations, common/scientific species, size, and health/status fields. Already queried for this block. Strong source for tree-inspection gameplay. | Census observations can age; status and health are observations from the survey, not live tree telemetry. |
| [NYC hydrants](https://data.cityofnewyork.us/browse?tags=hydrant) | Hydrant locations and mapped public-safety objects. Already queried for this block. | Use the official Fire Department/OTI source layer and check its observation/update date. |
| [NYC bus shelters](https://data.cityofnewyork.us/Transportation/Bus-Shelters/t4f2-8md7) | Shelter locations and transit-street context. Already queried for this block. | Shelter inventories and coordinates can change; confirm against the scene’s chosen date. |
| [NYC DOT street sign information](https://data.cityofnewyork.us/Transportation/Street-Sign-Information/nfid-uabd) | Regulatory/wayfinding sign records and street placement clues. Already queried for this corridor. | This is DOT street furniture/signage, not the words on a private shop fascia. |
| [NYC Parks Properties](https://data.cityofnewyork.us/Recreation/Parks-Properties/enfh-gkve) and [Parks Inspection Program inventory](https://data.cityofnewyork.us/browse?tags=parks%20inspection%20inventory) | Park/property names and inventories of park features where the scene includes parkland. | Park ownership/feature inventories are not complete inventories of all sidewalk objects; field-scale conditions may differ. |
| [NYC Parks Structures](https://data.cityofnewyork.us/browse?tags=nyc%20parks%20structures) | Building/structure locations within Parks property and address links. | Mostly relevant when the project depicts parks facilities. |
| [NYC 311 Service Requests](https://data.cityofnewyork.us/Social-Services/311-Service-Requests-from-2020-to-Present/erm2-nwe9) | Dated reports that can flag a broken object, sanitation issue, sign complaint, or changing local condition. | Complaints are reports, not verified ground truth; use only as a lead, never as proof of a storefront name or object state. |

## Civic destinations and neighborhood context

For schools, libraries, public safety buildings, community facilities, and commercial districts, use the agency’s own directory where possible. These datasets can support named landmarks and destination interactions, though they matter only when they fall inside the project’s area.

- [NYC DOE Public School Location Information](https://data.cityofnewyork.us/Education/NYC-DOE-Public-School-Location-Information/3bkj-34v2) — school names and locations; the listing is updated annually and its page reports a November 2024 update, so verify a current school year before using it as present-day truth.
- [FDNY Firehouse Listing](https://data.cityofnewyork.us/Public-Safety/FDNY-Firehouse-Listing/hc8x-tcnd) — named firehouses and locations; its page reports an April 2022 update, so use as stable context and confirm if the scene date depends on it.
- [NYC Business Improvement District boundaries](https://www.nyc.gov/site/sbs/neighborhoods/neighborhoods.page) — district boundaries and neighborhood commercial context. BID reports and commercial-district needs assessments can offer business-level snapshots, but are local publications rather than a complete current citywide tenant register.
- For libraries, use the relevant public library system’s official branch directory (Queens Public Library for Jackson Heights) rather than old community-created NYC Open Data views.
- For neighborhood services not covered above, search the issuing agency’s official NYC Open Data collection and verify the dataset owner and last data-update date before adopting it.

## How we will build the roster

**Exploratory lead from Josh, 2026-12-12:** His screenshot points to [userisaziz/google-maps-leads-scraper](https://github.com/userisaziz/google-maps-leads-scraper), a local tool whose author says it scans Google Maps by area and exports business listings to CSV. It has not been installed or run for Paseo, and its coverage claims have not been independently checked. If the roster is revisited, its output could supply candidate current business names and addresses for comparison with city records. A Maps listing alone cannot establish 2026 occupancy, exact storefront bay, or visible sign wording; keep dated city records and storefront photos as the deciding evidence. Contact-email extraction is not needed for this research.

1. Start from the modeled street frontage and building addresses, using building footprints and parcel/address references to organize the block.
2. Build candidate business names and date ranges from DOHMH, DCWP, and any applicable agency license/permit records. Preserve each source’s actual dates and name spelling.
3. Match address records to a particular storefront bay only when the evidence supports that match. Otherwise keep the bay as unknown.
4. Inspect the linked page’s photo gallery as well as its text and search snippets. Look for the business sign, street number, frontage materials, fascia, doors, glazing and window frames. Record what the photo directly shows and whether the visible address ties the sign to that frontage.
5. Record the photo’s capture date separately from the web page’s update date or review dates. If the photo date is not shown, say so; an undated photo can still support visible sign and storefront-finish details, but does not set the scene date.
6. Use the image to inform storefront finishes and openings, but do not infer structural building changes or the upper façade from a single tenant-frontage view. Keep photo source and date status with each observation.
7. Before closing the research, do a visual evidence check: did I inspect linked photos as images, not only page text? Could a photo answer a question about the sign, address, materials, doors or windows? Keep direct observations separate from guesses.
8. Mark gaps plainly: unknown sign text, uncertain bay, uncertain occupancy dates, stale dataset, or source coverage limit. Do not invent a building plaque or rename a business to make the art convenient.
9. For environmental objects and tree interactions, use the relevant city inventories, then check the date and completeness of the observations.

The roster is an agent-maintained research aid. Josh reviews the visible art and creative decisions in plain English; he is not expected to review dataset schemas, JSON, hashes, code, or technical logs.
