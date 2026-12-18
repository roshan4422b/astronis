alter table public.cms_meeting_bookings
  add column if not exists required_category text;
