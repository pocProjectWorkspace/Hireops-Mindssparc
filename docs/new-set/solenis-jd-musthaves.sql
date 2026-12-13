-- D-15 / D-21: imported Workday JDs screen against their real must-have sentences.
-- Moves the lines under each JD's 'Must-have requirements' heading into the requirements section,
-- drops the generated 'Hands-on experience with X' lines, and rebuilds the JD text.
-- Changing requirements makes the worker re-screen these applications automatically (AI cost, roughly $5).
-- Usage: psql "$DB" -X -v apply=0|1 -f solenis-jd-musthaves.sql
\set ON_ERROR_STOP on
BEGIN;
-- Business Coordinator - SAP: 0 must-have sentences
UPDATE jd_versions SET
  ai_metadata = jsonb_set(jsonb_set(ai_metadata, '{sections,requirements}', '[]'::jsonb),
                          '{sections,responsibilities}', '["About the role", "Coordinate SAP change requests between business process owners and the SAP application team; own requirement intake, prioritisation and release communication.", "6+ years in SAP business coordination or functional analysis", "Requirement gathering and change-request governance", "Working knowledge of SAP S/4HANA modules (FI, SD or MM)", "Stakeholder management across regions", "Location", "Hyderabad, Telangana", "Grade", "IN14"]'::jsonb),
  jd_text = '# Business Coordinator - SAP

Team: GBS India > IT > SAP Applications · Location: India - Hyderabad (GBS Hub) · Workday requisition JR-260444

## Responsibilities
- About the role
- Coordinate SAP change requests between business process owners and the SAP application team; own requirement intake, prioritisation and release communication.
- 6+ years in SAP business coordination or functional analysis
- Requirement gathering and change-request governance
- Working knowledge of SAP S/4HANA modules (FI, SD or MM)
- Stakeholder management across regions
- Location
- Hyderabad, Telangana
- Grade
- IN14',
  updated_at = now()
WHERE id = 'acf1d442-fc60-4deb-a625-41b972b1da6b';
-- Cash Application Analyst: 0 must-have sentences
UPDATE jd_versions SET
  ai_metadata = jsonb_set(jsonb_set(ai_metadata, '{sections,requirements}', '[]'::jsonb),
                          '{sections,responsibilities}', '["Apply incoming customer receipts (bank, lockbox, cheque) to open invoices in SAP accurately and on time.", "Investigate and resolve unapplied and unidentified cash with customers and collections teams.", "Perform daily bank reconciliations and clear suspense accounts.", "Support month-end close with AR ageing, cash reports and reconciliations."]'::jsonb),
  jd_text = '# Cash Application Analyst

Cash Application Analyst (Accounts Receivable Analyst) in GBS India — Order to Cash, Hyderabad, India. Imported from the sample Workday export, Workday requisition JR-24117 — review and edit before submitting.

## Responsibilities
- Apply incoming customer receipts (bank, lockbox, cheque) to open invoices in SAP accurately and on time.
- Investigate and resolve unapplied and unidentified cash with customers and collections teams.
- Perform daily bank reconciliations and clear suspense accounts.
- Support month-end close with AR ageing, cash reports and reconciliations.',
  updated_at = now()
WHERE id = '21778a65-345d-420c-9edc-15078f445a92';
-- Accounts Payable Senior Analyst: 0 must-have sentences
UPDATE jd_versions SET
  ai_metadata = jsonb_set(jsonb_set(ai_metadata, '{sections,requirements}', '[]'::jsonb),
                          '{sections,responsibilities}', '["Own end-to-end invoice processing including 2-way and 3-way PO matching.", "Resolve vendor queries and payment blocks; reconcile vendor statements.", "Prepare payment proposals and support weekly payment runs.", "Drive accruals, AP ageing and month-end close activities; coach junior analysts."]'::jsonb),
  jd_text = '# Accounts Payable Senior Analyst

Accounts Payable Senior Analyst (Accounts Payable Analyst) in GBS India — Procure to Pay, Hyderabad, India. Imported from the sample Workday export, Workday requisition JR-24121 — review and edit before submitting.

## Responsibilities
- Own end-to-end invoice processing including 2-way and 3-way PO matching.
- Resolve vendor queries and payment blocks; reconcile vendor statements.
- Prepare payment proposals and support weekly payment runs.
- Drive accruals, AP ageing and month-end close activities; coach junior analysts.',
  updated_at = now()
WHERE id = '3cb905b4-60f9-4a88-810e-fae1a822163b';
-- SAP FICO Consultant: 0 must-have sentences
UPDATE jd_versions SET
  ai_metadata = jsonb_set(jsonb_set(ai_metadata, '{sections,requirements}', '[]'::jsonb),
                          '{sections,responsibilities}', '["Configure and support SAP FI/CO (GL, AP, AR, asset accounting, cost centre accounting).", "Translate GBS finance process requirements into functional specifications.", "Lead testing, cut-over and hypercare for finance system changes.", "Partner with Order-to-Cash and Procure-to-Pay towers on automation and controls."]'::jsonb),
  jd_text = '# SAP FICO Consultant

SAP FICO Consultant (SAP Finance Consultant) in GBS India — Finance Systems, Hyderabad, India. Imported from the sample Workday export, Workday requisition JR-24130 — review and edit before submitting.

## Responsibilities
- Configure and support SAP FI/CO (GL, AP, AR, asset accounting, cost centre accounting).
- Translate GBS finance process requirements into functional specifications.
- Lead testing, cut-over and hypercare for finance system changes.
- Partner with Order-to-Cash and Procure-to-Pay towers on automation and controls.',
  updated_at = now()
WHERE id = '11057a48-fd5a-4910-9918-fe2b8d4f4eea';
-- Program & Transformation Lead: 6 must-have sentences
UPDATE jd_versions SET
  ai_metadata = jsonb_set(jsonb_set(ai_metadata, '{sections,requirements}', '["At least 8 years of experience in GBS, Shared Services, Consulting or Transformation roles.", "Proven track record of delivering large-scale, multi-country (global) transformations.", "Lean / Six Sigma process re-engineering (Black Belt or Green Belt preferred).", "Delivered automation and digital solutions (RPA, workflow, AI/analytics).", "Built business cases and tracked benefits realisation (cost, productivity, service levels).", "Led enterprise-wide change management and engaged senior global stakeholders."]'::jsonb),
                          '{sections,responsibilities}', '["About the role", "The Program & Transformation Lead designs and executes the GBS transformation vision and multi-year roadmap for Solenis GBS, aligned with enterprise and functional strategies. The role leads process re-engineering, drives adoption of best-in-class GBS operating models, enables automation and digital solutions, and leads enterprise-wide change management, governance and capability building.", "Key responsibilities", "1. Transformation Strategy & Roadmap", "Design and execute the GBS transformation vision and multi-year roadmap aligned with enterprise and functional strategies.", "Identify and prioritize transformation opportunities across processes, geographies, and service lines.", "Build strong business cases with clear value realization (cost, productivity, service levels, risk reduction).", "2. Process Excellence & Operating Model", "Lead end-to-end process re-engineering and standardization (Lean, Six Sigma, Design Thinking).", "Drive adoption of best-in-class GBS operating models (global process ownership, tiered service delivery, COEs).", "Establish and track KPIs, SLAs, and outcome-based performance measures.", "3. Digital & Automation Enablement", "Identify and implement automation and digital solutions (RPA, workflow, AI/ML, analytics, self-service).", "Partner with IT, Digital, and external vendors to deliver scalable and secure technology-enabled solutions.", "Drive intelligent automation pipeline and benefits realization.", "4. Change Management & Stakeholder Engagement", "Lead enterprise-wide change management including communication, training, and adoption management.", "Act as a trusted advisor to senior leaders and global stakeholders.", "Influence without authority across functions and regions.", "5. Governance & Program Management", "Establish robust transformation governance, cadence, and reporting.", "Manage multiple transformation programs simultaneously, ensuring disciplined execution and risk mitigation.", "Track benefits realization and ensure post-implementation value sustainment.", "6. Capability Building & Culture", "Build and embed a continuous improvement and transformation mindset within GBS teams.", "Coach and mentor process owners, transformation managers, and CI practitioners.", "Contribute to GBS maturity model advancement.", "Nice to have", "Lean Six Sigma Black Belt / Green Belt", "PMP / PRINCE2 / SAFe", "Change Management (Prosci, ADKAR)", "RPA or Digital Transformation certifications", "MBA or equivalent"]'::jsonb),
  jd_text = '# Program & Transformation Lead

Team: GBS India > GBS Excellence > Transformation Office · Location: India - Hyderabad (GBS Hub) · Workday requisition JR-260411

## Responsibilities
- About the role
- The Program & Transformation Lead designs and executes the GBS transformation vision and multi-year roadmap for Solenis GBS, aligned with enterprise and functional strategies. The role leads process re-engineering, drives adoption of best-in-class GBS operating models, enables automation and digital solutions, and leads enterprise-wide change management, governance and capability building.
- Key responsibilities
- 1. Transformation Strategy & Roadmap
- Design and execute the GBS transformation vision and multi-year roadmap aligned with enterprise and functional strategies.
- Identify and prioritize transformation opportunities across processes, geographies, and service lines.
- Build strong business cases with clear value realization (cost, productivity, service levels, risk reduction).
- 2. Process Excellence & Operating Model
- Lead end-to-end process re-engineering and standardization (Lean, Six Sigma, Design Thinking).
- Drive adoption of best-in-class GBS operating models (global process ownership, tiered service delivery, COEs).
- Establish and track KPIs, SLAs, and outcome-based performance measures.
- 3. Digital & Automation Enablement
- Identify and implement automation and digital solutions (RPA, workflow, AI/ML, analytics, self-service).
- Partner with IT, Digital, and external vendors to deliver scalable and secure technology-enabled solutions.
- Drive intelligent automation pipeline and benefits realization.
- 4. Change Management & Stakeholder Engagement
- Lead enterprise-wide change management including communication, training, and adoption management.
- Act as a trusted advisor to senior leaders and global stakeholders.
- Influence without authority across functions and regions.
- 5. Governance & Program Management
- Establish robust transformation governance, cadence, and reporting.
- Manage multiple transformation programs simultaneously, ensuring disciplined execution and risk mitigation.
- Track benefits realization and ensure post-implementation value sustainment.
- 6. Capability Building & Culture
- Build and embed a continuous improvement and transformation mindset within GBS teams.
- Coach and mentor process owners, transformation managers, and CI practitioners.
- Contribute to GBS maturity model advancement.
- Nice to have
- Lean Six Sigma Black Belt / Green Belt
- PMP / PRINCE2 / SAFe
- Change Management (Prosci, ADKAR)
- RPA or Digital Transformation certifications
- MBA or equivalent

## Requirements
- At least 8 years of experience in GBS, Shared Services, Consulting or Transformation roles.
- Proven track record of delivering large-scale, multi-country (global) transformations.
- Lean / Six Sigma process re-engineering (Black Belt or Green Belt preferred).
- Delivered automation and digital solutions (RPA, workflow, AI/analytics).
- Built business cases and tracked benefits realisation (cost, productivity, service levels).
- Led enterprise-wide change management and engaged senior global stakeholders.',
  updated_at = now()
WHERE id = '4e0c2e0a-1d0f-4c60-920c-707f0d6d66b3';
-- SDL / Head - Automation and Productivity (GBS): 2 must-have sentences
UPDATE jd_versions SET
  ai_metadata = jsonb_set(jsonb_set(ai_metadata, '{sections,requirements}', '["At least 12 years of experience, including leadership roles, in GBS / shared services automation, digital or transformation.", "Built and governed an enterprise automation portfolio (demand intake, prioritisation, value realisation)."]'::jsonb),
                          '{sections,responsibilities}', '["About the role", "The SDL / Head – GBS Automation and Productivity will lead the automation, AI adoption, productivity enablement, governance, delivery, and value realization agenda across Global Business Services. The role will be accountable for building a structured and scalable automation and productivity engine that supports year-on-year efficiency improvement across GBS functions and sites.", "This leader will serve as the strategic and operational bridge between Group AI initiatives by functions like Finance etc, GBS transformation priorities, IT / enterprise architecture, and business functions. The role will translate GBS productivity targets into prioritized automation roadmaps, measurable initiatives, delivery plans, and sustained benefit realization.", "Reporting Line: Reports to the Head of GBS.", "Role context and business need: Automation, AI, RPA, analytics, process mining, and productivity initiatives are currently managed across multiple teams and functions. While this has created pockets of progress, the model also creates fragmentation, duplication, slower speed-to-value, inconsistent governance, and limited visibility into enterprise-wide benefits.", "Establish one accountable lead for GBS automation, AI adoption, productivity delivery, and value realization", "Convert GBS productivity targets into a qualified pipeline of automation opportunities, roadmaps, and measurable outcomes", "Create a unified demand intake, prioritization, governance, and delivery model across functions", "Improve utilization of strategic platforms such as Celonis, RPA, low-code / no-code, AI / GenAI, and SaaS solutions", "Reduce duplication, fragmented technology adoption, and multiple uncoordinated approaches to the business", "Build reusable playbooks, assets, standards, and delivery approaches that can scale across Hyderabad and other GBS locations", "Key responsibilities", "1. Strategy, Roadmap and Leadership", "Develop and maintain the GBS automation and productivity roadmap aligned to GBS strategy, enterprise AI priorities, and functional productivity targets.", "Identify, shape, and prioritize high-value automation, AI, process mining, and productivity opportunities across GBS functions.", "Partner with GBS leadership, functional leaders, IT, and enterprise architecture to ensure automation initiatives are business-led, scalable, secure, and aligned to technology standards.", "Position GBS as a strategic transformation enabler by creating a repeatable model for automation-led productivity and innovation.", "2. Governance, Architecture and Standards", "Establish governance for automation, AI, tools, platforms, demand intake, prioritization, solution design, delivery, and benefits tracking.", "Work closely with IT and enterprise architecture to define approved technology standards, security requirements, architecture principles, and reusable design patterns.", "Create guardrails for low-code / no-code, citizen development, AI / GenAI adoption, process mining, RPA, and SaaS automation use cases.", "Ensure solutions are scalable, reusable, compliant, and aligned to enterprise technology strategy.", "3. Delivery and Portfolio Management", "Act as the single delivery lead for GBS automation and productivity initiatives, coordinating across AI COE, Celonis value architects, RPA, low-code / no-code teams, SaaS application teams, and functional SMEs.", "Build and manage a transparent automation portfolio covering ideation, qualification, business case, prioritization, delivery, adoption, and benefit realization.", "Drive faster speed-to-value through standardized intake, demand management, delivery methods, reusable components, and clear ownership.", "Track initiative-level progress, risks, dependencies, financial impact, capacity release, and adoption outcomes through structured governance forums.", "4. GBS Productivity Enablement and Value Realization", "Partner with each GBS function to translate annual productivity targets into automation-enabled savings, capacity release, process simplification, and efficiency programs.", "Create a consolidated productivity pipeline covering identified opportunities, validated business cases, in-flight initiatives, expected benefits, realized outcomes, and sustainment plans.", "Define consistent baseline, measurement, value-tracking, and ownership mechanisms to ensure benefits are credible, visible, and repeatable.", "Drive a continuous year-on-year productivity agenda at the GBS level through measurable delivered value, structured governance, and sustained adoption.", "5. Capability Building, Adoption and Change", "Improve AI literacy, automation awareness, and technology adoption across GBS functions.", "Build capability through playbooks, use-case libraries, training, communications, communities of practice, and change management support.", "Evaluate emerging technologies and innovation opportunities, moving promising concepts from proof of concept to scalable deployment.", "Create a business-friendly engagement model that reduces noise for stakeholders and provides one clear route for automation and productivity support."]'::jsonb),
  jd_text = '# SDL / Head - Automation and Productivity (GBS)

Team: GBS India > GBS Excellence > Automation & Productivity · Location: India - Hyderabad (GBS Hub) · Workday requisition JR-260418

## Responsibilities
- About the role
- The SDL / Head – GBS Automation and Productivity will lead the automation, AI adoption, productivity enablement, governance, delivery, and value realization agenda across Global Business Services. The role will be accountable for building a structured and scalable automation and productivity engine that supports year-on-year efficiency improvement across GBS functions and sites.
- This leader will serve as the strategic and operational bridge between Group AI initiatives by functions like Finance etc, GBS transformation priorities, IT / enterprise architecture, and business functions. The role will translate GBS productivity targets into prioritized automation roadmaps, measurable initiatives, delivery plans, and sustained benefit realization.
- Reporting Line: Reports to the Head of GBS.
- Role context and business need: Automation, AI, RPA, analytics, process mining, and productivity initiatives are currently managed across multiple teams and functions. While this has created pockets of progress, the model also creates fragmentation, duplication, slower speed-to-value, inconsistent governance, and limited visibility into enterprise-wide benefits.
- Establish one accountable lead for GBS automation, AI adoption, productivity delivery, and value realization
- Convert GBS productivity targets into a qualified pipeline of automation opportunities, roadmaps, and measurable outcomes
- Create a unified demand intake, prioritization, governance, and delivery model across functions
- Improve utilization of strategic platforms such as Celonis, RPA, low-code / no-code, AI / GenAI, and SaaS solutions
- Reduce duplication, fragmented technology adoption, and multiple uncoordinated approaches to the business
- Build reusable playbooks, assets, standards, and delivery approaches that can scale across Hyderabad and other GBS locations
- Key responsibilities
- 1. Strategy, Roadmap and Leadership
- Develop and maintain the GBS automation and productivity roadmap aligned to GBS strategy, enterprise AI priorities, and functional productivity targets.
- Identify, shape, and prioritize high-value automation, AI, process mining, and productivity opportunities across GBS functions.
- Partner with GBS leadership, functional leaders, IT, and enterprise architecture to ensure automation initiatives are business-led, scalable, secure, and aligned to technology standards.
- Position GBS as a strategic transformation enabler by creating a repeatable model for automation-led productivity and innovation.
- 2. Governance, Architecture and Standards
- Establish governance for automation, AI, tools, platforms, demand intake, prioritization, solution design, delivery, and benefits tracking.
- Work closely with IT and enterprise architecture to define approved technology standards, security requirements, architecture principles, and reusable design patterns.
- Create guardrails for low-code / no-code, citizen development, AI / GenAI adoption, process mining, RPA, and SaaS automation use cases.
- Ensure solutions are scalable, reusable, compliant, and aligned to enterprise technology strategy.
- 3. Delivery and Portfolio Management
- Act as the single delivery lead for GBS automation and productivity initiatives, coordinating across AI COE, Celonis value architects, RPA, low-code / no-code teams, SaaS application teams, and functional SMEs.
- Build and manage a transparent automation portfolio covering ideation, qualification, business case, prioritization, delivery, adoption, and benefit realization.
- Drive faster speed-to-value through standardized intake, demand management, delivery methods, reusable components, and clear ownership.
- Track initiative-level progress, risks, dependencies, financial impact, capacity release, and adoption outcomes through structured governance forums.
- 4. GBS Productivity Enablement and Value Realization
- Partner with each GBS function to translate annual productivity targets into automation-enabled savings, capacity release, process simplification, and efficiency programs.
- Create a consolidated productivity pipeline covering identified opportunities, validated business cases, in-flight initiatives, expected benefits, realized outcomes, and sustainment plans.
- Define consistent baseline, measurement, value-tracking, and ownership mechanisms to ensure benefits are credible, visible, and repeatable.
- Drive a continuous year-on-year productivity agenda at the GBS level through measurable delivered value, structured governance, and sustained adoption.
- 5. Capability Building, Adoption and Change
- Improve AI literacy, automation awareness, and technology adoption across GBS functions.
- Build capability through playbooks, use-case libraries, training, communications, communities of practice, and change management support.
- Evaluate emerging technologies and innovation opportunities, moving promising concepts from proof of concept to scalable deployment.
- Create a business-friendly engagement model that reduces noise for stakeholders and provides one clear route for automation and productivity support.

## Requirements
- At least 12 years of experience, including leadership roles, in GBS / shared services automation, digital or transformation.
- Built and governed an enterprise automation portfolio (demand intake, prioritisation, value realisation).',
  updated_at = now()
WHERE id = '41ff5851-a099-4ebc-9799-494862cb1d88';
-- Transformation & Continuous Improvement Manager: 6 must-have sentences
UPDATE jd_versions SET
  ai_metadata = jsonb_set(jsonb_set(ai_metadata, '{sections,requirements}', '["At least 5 years in GBS / Shared Services, Process Excellence, PMO, Operations Excellence, Consulting or Transformation roles.", "Has delivered Lean / Six Sigma continuous improvement projects (Lean Six Sigma Green Belt or equivalent).", "Process mapping and root cause analysis (VSM, fishbone, 5-Whys).", "PMO / programme governance: project plans, RAID logs, steering committee materials.", "Builds Power BI / Excel dashboards for productivity and benefits tracking.", "Automation opportunity assessment (RPA / workflow) and benefit tracking."]'::jsonb),
                          '{sections,responsibilities}', '["About the role", "Supports the delivery of GBS transformation initiatives by driving process improvement projects, coordinating transformation programs, tracking benefits realization, and enabling adoption of digital and automation solutions. Works closely with Global Process Owners, Functional Leaders, GBS Operations teams, and Transformation Leads to execute strategic transformation priorities and foster a culture of continuous improvement.", "Key responsibilities", "1. Transformation Program Execution", "Support the execution of GBS transformation initiatives and workstreams.", "Coordinate project plans, timelines, milestones, and deliverables across functions.", "Monitor project progress and escalate risks, issues, and dependencies.", "Prepare status reports, dashboards, and leadership updates.", "2. Process Excellence & Continuous Improvement", "Identify process improvement opportunities across Finance, HR, Procurement, Customer Service, IT, and other GBS functions.", "Facilitate Lean and Continuous Improvement workshops.", "Conduct process mapping, root cause analysis, and waste elimination exercises.", "Support standardization and best-practice deployment across locations.", "3. Digital & Automation Enablement", "Partner with business teams to identify automation and productivity opportunities.", "Support implementation of workflow, RPA, AI, analytics, and self-service initiatives.", "Track automation benefits and adoption metrics.", "Maintain transformation opportunity pipelines and benefit trackers.", "4. Change Management & Adoption", "Support communication and change management activities.", "Develop training materials, user guides, and adoption plans.", "Coordinate stakeholder engagement workshops and feedback sessions.", "Monitor adoption, compliance, and sustainability of implemented solutions.", "5. Governance & PMO Support", "Maintain transformation governance routines and action trackers.", "Support preparation of Steering Committee and leadership review materials.", "Track project KPIs, SLAs, milestones, and benefits realization.", "Ensure compliance with project management standards and methodologies.", "6. Analytics & Value Realization", "Develop productivity dashboards and performance reporting.", "Analyze operational data to identify trends and improvement opportunities.", "Support business case development and ROI calculations.", "Measure realized savings, productivity gains, and service improvement outcomes."]'::jsonb),
  jd_text = '# Transformation & Continuous Improvement Manager

Team: GBS India > GBS Excellence > Transformation Office · Location: India - Hyderabad (GBS Hub) · Workday requisition JR-260423

## Responsibilities
- About the role
- Supports the delivery of GBS transformation initiatives by driving process improvement projects, coordinating transformation programs, tracking benefits realization, and enabling adoption of digital and automation solutions. Works closely with Global Process Owners, Functional Leaders, GBS Operations teams, and Transformation Leads to execute strategic transformation priorities and foster a culture of continuous improvement.
- Key responsibilities
- 1. Transformation Program Execution
- Support the execution of GBS transformation initiatives and workstreams.
- Coordinate project plans, timelines, milestones, and deliverables across functions.
- Monitor project progress and escalate risks, issues, and dependencies.
- Prepare status reports, dashboards, and leadership updates.
- 2. Process Excellence & Continuous Improvement
- Identify process improvement opportunities across Finance, HR, Procurement, Customer Service, IT, and other GBS functions.
- Facilitate Lean and Continuous Improvement workshops.
- Conduct process mapping, root cause analysis, and waste elimination exercises.
- Support standardization and best-practice deployment across locations.
- 3. Digital & Automation Enablement
- Partner with business teams to identify automation and productivity opportunities.
- Support implementation of workflow, RPA, AI, analytics, and self-service initiatives.
- Track automation benefits and adoption metrics.
- Maintain transformation opportunity pipelines and benefit trackers.
- 4. Change Management & Adoption
- Support communication and change management activities.
- Develop training materials, user guides, and adoption plans.
- Coordinate stakeholder engagement workshops and feedback sessions.
- Monitor adoption, compliance, and sustainability of implemented solutions.
- 5. Governance & PMO Support
- Maintain transformation governance routines and action trackers.
- Support preparation of Steering Committee and leadership review materials.
- Track project KPIs, SLAs, milestones, and benefits realization.
- Ensure compliance with project management standards and methodologies.
- 6. Analytics & Value Realization
- Develop productivity dashboards and performance reporting.
- Analyze operational data to identify trends and improvement opportunities.
- Support business case development and ROI calculations.
- Measure realized savings, productivity gains, and service improvement outcomes.

## Requirements
- At least 5 years in GBS / Shared Services, Process Excellence, PMO, Operations Excellence, Consulting or Transformation roles.
- Has delivered Lean / Six Sigma continuous improvement projects (Lean Six Sigma Green Belt or equivalent).
- Process mapping and root cause analysis (VSM, fishbone, 5-Whys).
- PMO / programme governance: project plans, RAID logs, steering committee materials.
- Builds Power BI / Excel dashboards for productivity and benefits tracking.
- Automation opportunity assessment (RPA / workflow) and benefit tracking.',
  updated_at = now()
WHERE id = 'ef1ebf4d-0546-4b10-b99f-d50d3971b366';
-- Accounts Payable Analyst: 7 must-have sentences
UPDATE jd_versions SET
  ai_metadata = jsonb_set(jsonb_set(ai_metadata, '{sections,requirements}', '["At least 2 years of hands-on Accounts Payable / Procure-to-Pay (P2P) experience.", "End-to-end processing of PO and non-PO invoices, including 2-way / 3-way match.", "Vendor reconciliation: vendor statement reconciliation and clearing of open items.", "Working experience of SAP FI/MM for AP (e.g. MIRO, FB60, F-53, FBL1N).", "Working knowledge of Indian GST (input tax credit) and TDS on vendor invoices.", "Month-end close support for AP: accruals, GR/IR review and AP ageing.", "Advanced Excel (VLOOKUP/XLOOKUP, pivot tables) for reconciliations and reporting."]'::jsonb),
                          '{sections,responsibilities}', '["About the role", "Solenis GBS India in Hyderabad is scaling its Procure-to-Pay (P2P) tower to support Solenis entities across India, North America and Europe. As an Accounts Payable Analyst you will own end-to-end processing of supplier invoices, keep vendor accounts clean and support a timely month-end close.", "This is a high-volume hiring drive: we are adding 12 analysts to the P2P team in the first quarter of 2027. You will work in a structured shared-services environment with defined SLAs, quality checks and clear growth paths into senior analyst and team lead roles.", "Key responsibilities", "Invoice processing", "Process PO and non-PO supplier invoices end-to-end within agreed SLAs, performing 2-way and 3-way match against purchase orders and goods receipts.", "Resolve price and quantity blocks with buyers and requisitioners; escalate exceptions in line with the delegation of authority.", "Identify and prevent duplicate invoices and payments.", "Vendor accounts", "Perform vendor statement reconciliations and clear aged open items.", "Respond to supplier and internal queries through the AP helpdesk.", "Support vendor master data hygiene in partnership with the master data team.", "Compliance and close", "Apply GST (input tax credit, reverse charge) and TDS correctly on Indian vendor invoices.", "Support month-end close: AP accruals, GR/IR review and AP ageing reporting.", "Provide documentation for internal, statutory and SOX audits.", "Continuous improvement", "Maintain desk procedures and contribute ideas to reduce manual effort and improve first-time-right rates.", "Nice to have", "B.Com / M.Com / MBA (Finance); CA Inter or CMA Inter is a plus.", "Experience in a GBS / shared services centre serving multiple countries.", "Exposure to OCR / invoice automation tools or Ariba.", "Comfortable working in rotational shifts for US/EU coverage when required.", "Experience", "2-5 years of Accounts Payable / P2P experience, ideally in a shared services or GBS environment.", "Location", "Hyderabad, Telangana (Solenis GBS hub). Work from office; rotational shifts may apply.", "Grade", "IN09"]'::jsonb),
  jd_text = '# Accounts Payable Analyst

Team: GBS India > Finance > Procure to Pay · Location: India - Hyderabad (GBS Hub) · Workday requisition JR-260452

## Responsibilities
- About the role
- Solenis GBS India in Hyderabad is scaling its Procure-to-Pay (P2P) tower to support Solenis entities across India, North America and Europe. As an Accounts Payable Analyst you will own end-to-end processing of supplier invoices, keep vendor accounts clean and support a timely month-end close.
- This is a high-volume hiring drive: we are adding 12 analysts to the P2P team in the first quarter of 2027. You will work in a structured shared-services environment with defined SLAs, quality checks and clear growth paths into senior analyst and team lead roles.
- Key responsibilities
- Invoice processing
- Process PO and non-PO supplier invoices end-to-end within agreed SLAs, performing 2-way and 3-way match against purchase orders and goods receipts.
- Resolve price and quantity blocks with buyers and requisitioners; escalate exceptions in line with the delegation of authority.
- Identify and prevent duplicate invoices and payments.
- Vendor accounts
- Perform vendor statement reconciliations and clear aged open items.
- Respond to supplier and internal queries through the AP helpdesk.
- Support vendor master data hygiene in partnership with the master data team.
- Compliance and close
- Apply GST (input tax credit, reverse charge) and TDS correctly on Indian vendor invoices.
- Support month-end close: AP accruals, GR/IR review and AP ageing reporting.
- Provide documentation for internal, statutory and SOX audits.
- Continuous improvement
- Maintain desk procedures and contribute ideas to reduce manual effort and improve first-time-right rates.
- Nice to have
- B.Com / M.Com / MBA (Finance); CA Inter or CMA Inter is a plus.
- Experience in a GBS / shared services centre serving multiple countries.
- Exposure to OCR / invoice automation tools or Ariba.
- Comfortable working in rotational shifts for US/EU coverage when required.
- Experience
- 2-5 years of Accounts Payable / P2P experience, ideally in a shared services or GBS environment.
- Location
- Hyderabad, Telangana (Solenis GBS hub). Work from office; rotational shifts may apply.
- Grade
- IN09

## Requirements
- At least 2 years of hands-on Accounts Payable / Procure-to-Pay (P2P) experience.
- End-to-end processing of PO and non-PO invoices, including 2-way / 3-way match.
- Vendor reconciliation: vendor statement reconciliation and clearing of open items.
- Working experience of SAP FI/MM for AP (e.g. MIRO, FB60, F-53, FBL1N).
- Working knowledge of Indian GST (input tax credit) and TDS on vendor invoices.
- Month-end close support for AP: accruals, GR/IR review and AP ageing.
- Advanced Excel (VLOOKUP/XLOOKUP, pivot tables) for reconciliations and reporting.',
  updated_at = now()
WHERE id = 'ec3d740e-8b98-4dee-8892-c39c00eff18e';
-- Accounting Assistant III: 0 must-have sentences
UPDATE jd_versions SET
  ai_metadata = jsonb_set(jsonb_set(ai_metadata, '{sections,requirements}', '[]'::jsonb),
                          '{sections,responsibilities}', '["About the role", "Support the GBS Record-to-Report team with journal entries, balance sheet reconciliations and month-end close activities for Solenis entities.", "1-3 years of general ledger / R2R experience", "Balance sheet reconciliations and journal entries", "Working knowledge of SAP FI", "Good Excel skills", "Location", "Hyderabad, Telangana", "Grade", "IN09"]'::jsonb),
  jd_text = '# Accounting Assistant III

Team: GBS India > Finance > Record to Report · Location: India - Hyderabad (GBS Hub) · Workday requisition JR-260429

## Responsibilities
- About the role
- Support the GBS Record-to-Report team with journal entries, balance sheet reconciliations and month-end close activities for Solenis entities.
- 1-3 years of general ledger / R2R experience
- Balance sheet reconciliations and journal entries
- Working knowledge of SAP FI
- Good Excel skills
- Location
- Hyderabad, Telangana
- Grade
- IN09',
  updated_at = now()
WHERE id = '5dc1ed7a-c15e-4013-9946-f38fe9871fd4';
-- Territory Manager - Institutional (North India): 7 must-have sentences
UPDATE jd_versions SET
  ai_metadata = jsonb_set(jsonb_set(ai_metadata, '{sections,requirements}', '["At least 4 years of B2B field sales experience in institutional / hygiene / cleaning chemicals, hospitality supplies or similar consumables.", "Has owned a sales territory with revenue targets and a record of achieving or exceeding them.", "Distributor / channel partner management (appointment, stock, credit, claims).", "Key account management with hotels, hospitals, facility management companies or institutions.", "New customer acquisition through product demonstrations, trials and site surveys.", "Based in Delhi NCR (or willing to relocate) and able to travel extensively across North India.", "Uses CRM (e.g. Salesforce or similar) for pipeline tracking and sales forecasting."]'::jsonb),
                          '{sections,responsibilities}', '["About the role", "Solenis India Commercial serves institutional customers - hotels, hospitals, facility management companies, corporate campuses and food service operators - with cleaning and hygiene chemicals, dispensing systems and on-site service. The Institutional business in North India is organised across four sub-businesses (Building Care, Hospitality, Healthcare and Food Service).", "As Territory Manager - Institutional (North) you will own revenue for the Delhi NCR territory and adjoining markets, grow key accounts, manage our distributor network and win new customers through demonstrations and trials. This is a field role with extensive travel.", "Key responsibilities", "Territory revenue", "Deliver the annual sales and gross-margin plan for the territory.", "Build monthly and quarterly forecasts and track performance in CRM.", "Customers and channel", "Manage and grow key accounts across hotels, hospitals, FM companies and institutions.", "Appoint, develop and review distributors: stock norms, credit, claims and secondary sales.", "Acquire new customers through site surveys, product demonstrations and trials.", "Service and compliance", "Coordinate with technical service for dispenser installation and staff training.", "Ensure timely collections and adherence to pricing and credit policies.", "Nice to have", "Graduate in Science / Commerce; MBA (Marketing) preferred.", "Existing relationships with hotel housekeeping, hospital infection-control or FM procurement teams in North India.", "Knowledge of cleaning chemical dilution, dosing and dispensing systems.", "Two-wheeler / four-wheeler with valid driving licence.", "Experience", "5-8 years of B2B field sales, with at least 4 years in institutional / hygiene / hospitality consumables.", "Location", "Delhi NCR (Gurugram base), covering Delhi NCR, Haryana, Punjab and western Uttar Pradesh. Field role, 60%+ travel.", "Grade", "IN12"]'::jsonb),
  jd_text = '# Territory Manager - Institutional (North India)

Team: India Commercial > Institutional > North · Location: India - Gurugram (Field - Delhi NCR) · Workday requisition JR-260437

## Responsibilities
- About the role
- Solenis India Commercial serves institutional customers - hotels, hospitals, facility management companies, corporate campuses and food service operators - with cleaning and hygiene chemicals, dispensing systems and on-site service. The Institutional business in North India is organised across four sub-businesses (Building Care, Hospitality, Healthcare and Food Service).
- As Territory Manager - Institutional (North) you will own revenue for the Delhi NCR territory and adjoining markets, grow key accounts, manage our distributor network and win new customers through demonstrations and trials. This is a field role with extensive travel.
- Key responsibilities
- Territory revenue
- Deliver the annual sales and gross-margin plan for the territory.
- Build monthly and quarterly forecasts and track performance in CRM.
- Customers and channel
- Manage and grow key accounts across hotels, hospitals, FM companies and institutions.
- Appoint, develop and review distributors: stock norms, credit, claims and secondary sales.
- Acquire new customers through site surveys, product demonstrations and trials.
- Service and compliance
- Coordinate with technical service for dispenser installation and staff training.
- Ensure timely collections and adherence to pricing and credit policies.
- Nice to have
- Graduate in Science / Commerce; MBA (Marketing) preferred.
- Existing relationships with hotel housekeeping, hospital infection-control or FM procurement teams in North India.
- Knowledge of cleaning chemical dilution, dosing and dispensing systems.
- Two-wheeler / four-wheeler with valid driving licence.
- Experience
- 5-8 years of B2B field sales, with at least 4 years in institutional / hygiene / hospitality consumables.
- Location
- Delhi NCR (Gurugram base), covering Delhi NCR, Haryana, Punjab and western Uttar Pradesh. Field role, 60%+ travel.
- Grade
- IN12

## Requirements
- At least 4 years of B2B field sales experience in institutional / hygiene / cleaning chemicals, hospitality supplies or similar consumables.
- Has owned a sales territory with revenue targets and a record of achieving or exceeding them.
- Distributor / channel partner management (appointment, stock, credit, claims).
- Key account management with hotels, hospitals, facility management companies or institutions.
- New customer acquisition through product demonstrations, trials and site surveys.
- Based in Delhi NCR (or willing to relocate) and able to travel extensively across North India.
- Uses CRM (e.g. Salesforce or similar) for pipeline tracking and sales forecasting.',
  updated_at = now()
WHERE id = '35419c30-ac41-4f1c-8af8-4babf66b553f';
-- Tableau Analyst: 0 must-have sentences
UPDATE jd_versions SET
  ai_metadata = jsonb_set(jsonb_set(ai_metadata, '{sections,requirements}', '[]'::jsonb),
                          '{sections,responsibilities}', '["About the role", "Build and maintain Tableau dashboards for GBS and commercial stakeholders, from data preparation through publishing and governance.", "3+ years building Tableau dashboards", "Strong SQL", "Data modelling and data preparation (Tableau Prep or similar)", "Requirement gathering with business users", "Location", "Hyderabad, Telangana", "Grade", "IN12"]'::jsonb),
  jd_text = '# Tableau Analyst

Team: GBS India > IT > IT Non SAP > Analytics · Location: India - Hyderabad (GBS Hub) · Workday requisition JR-260458

## Responsibilities
- About the role
- Build and maintain Tableau dashboards for GBS and commercial stakeholders, from data preparation through publishing and governance.
- 3+ years building Tableau dashboards
- Strong SQL
- Data modelling and data preparation (Tableau Prep or similar)
- Requirement gathering with business users
- Location
- Hyderabad, Telangana
- Grade
- IN12',
  updated_at = now()
WHERE id = '6cc17ed0-8be7-4275-bd0f-ec6727fb14a4';
-- Plant Accountant - Manufacturing: 7 must-have sentences
UPDATE jd_versions SET
  ai_metadata = jsonb_set(jsonb_set(ai_metadata, '{sections,requirements}', '["At least 4 years of plant / factory accounting experience at a manufacturing site.", "CA (Inter or Final), CMA (Inter or Final) or M.Com qualification.", "Product costing, standard cost and variance analysis (material price, usage, overhead absorption).", "Inventory valuation and physical stock verification (RM, WIP, FG).", "SAP FI-CO / CO-PC experience (e.g. CK11N, KSB1, cost-centre accounting).", "Plant month-end close: accruals, provisions, fixed asset capitalisation / CWIP.", "Statutory compliance support at plant: GST, TDS and statutory / internal audit."]'::jsonb),
                          '{sections,responsibilities}', '["About the role", "The Solenis Taloja plant (Navi Mumbai) manufactures water treatment and process chemicals for Indian industrial customers. The Plant Accountant is the finance partner to the plant leadership team, responsible for accurate cost and inventory accounting, a disciplined month-end close and statutory compliance at site.", "You will work closely with production, supply chain, stores and the GBS record-to-report team in Hyderabad.", "Key responsibilities", "Costing and inventory", "Run standard cost estimates and analyse material price, usage, yield and overhead absorption variances.", "Own inventory valuation for raw material, WIP and finished goods, including slow-moving provisions.", "Lead periodic physical stock verification and reconcile differences.", "Close and reporting", "Complete plant month-end close: accruals, provisions, CWIP and fixed asset capitalisation.", "Prepare plant P&L, conversion cost and budget-vs-actual reports for the plant head.", "Compliance and controls", "Coordinate GST and TDS compliance at the plant with the indirect tax team.", "Act as audit point of contact at site for statutory, internal and tax audits.", "Nice to have", "Experience in a chemicals, pharma or process-manufacturing plant.", "Exposure to Ind AS and transfer-pricing documentation.", "Experience working with a GBS / shared-services R2R team.", "Experience", "4-7 years in plant / factory accounting with a CA Inter, CMA or M.Com qualification.", "Location", "Taloja MIDC, Navi Mumbai, Maharashtra (plant-based, work from site).", "Grade", "IN12"]'::jsonb),
  jd_text = '# Plant Accountant - Manufacturing

Team: India Operations > Manufacturing > Taloja Plant > Plant Finance · Location: India - Taloja Plant (Navi Mumbai) · Workday requisition JR-260466

## Responsibilities
- About the role
- The Solenis Taloja plant (Navi Mumbai) manufactures water treatment and process chemicals for Indian industrial customers. The Plant Accountant is the finance partner to the plant leadership team, responsible for accurate cost and inventory accounting, a disciplined month-end close and statutory compliance at site.
- You will work closely with production, supply chain, stores and the GBS record-to-report team in Hyderabad.
- Key responsibilities
- Costing and inventory
- Run standard cost estimates and analyse material price, usage, yield and overhead absorption variances.
- Own inventory valuation for raw material, WIP and finished goods, including slow-moving provisions.
- Lead periodic physical stock verification and reconcile differences.
- Close and reporting
- Complete plant month-end close: accruals, provisions, CWIP and fixed asset capitalisation.
- Prepare plant P&L, conversion cost and budget-vs-actual reports for the plant head.
- Compliance and controls
- Coordinate GST and TDS compliance at the plant with the indirect tax team.
- Act as audit point of contact at site for statutory, internal and tax audits.
- Nice to have
- Experience in a chemicals, pharma or process-manufacturing plant.
- Exposure to Ind AS and transfer-pricing documentation.
- Experience working with a GBS / shared-services R2R team.
- Experience
- 4-7 years in plant / factory accounting with a CA Inter, CMA or M.Com qualification.
- Location
- Taloja MIDC, Navi Mumbai, Maharashtra (plant-based, work from site).
- Grade
- IN12

## Requirements
- At least 4 years of plant / factory accounting experience at a manufacturing site.
- CA (Inter or Final), CMA (Inter or Final) or M.Com qualification.
- Product costing, standard cost and variance analysis (material price, usage, overhead absorption).
- Inventory valuation and physical stock verification (RM, WIP, FG).
- SAP FI-CO / CO-PC experience (e.g. CK11N, KSB1, cost-centre accounting).
- Plant month-end close: accruals, provisions, fixed asset capitalisation / CWIP.
- Statutory compliance support at plant: GST, TDS and statutory / internal audit.',
  updated_at = now()
WHERE id = 'a4c124f7-4b35-432e-905e-ad618244eac6';
SELECT 'check' AS chk, p.title, jsonb_array_length(j.ai_metadata->'sections'->'requirements') AS must_haves, position('Hands-on experience with' in j.jd_text) > 0 AS generic_left FROM jd_versions j JOIN positions p ON p.id = j.position_id WHERE j.ai_metadata->>'source' = 'workday_import_preview' ORDER BY 2;
\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
