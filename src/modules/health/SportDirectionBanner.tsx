type SportDirectionBannerProps = {
  title: string;
  description: string;
  image: string;
  accent: string;
  onOpen?: () => void;
};

export function SportDirectionBanner({ title, description, image, accent, onOpen }: SportDirectionBannerProps) {
  const content = (
    <>
      <img className="sport-banner__image" src={image} alt="" loading="lazy" decoding="async" />
      <span className="sport-banner__scrim" aria-hidden="true" />
      <span className="sport-banner__accent">{accent}</span>
      <span className="sport-banner__copy">
        <strong>{title}</strong>
        <span>{description}</span>
      </span>
    </>
  );

  return onOpen ? (
    <button className="sport-banner sport-banner--interactive" type="button" onClick={onOpen} aria-label={`Открыть направление: ${title}`}>
      {content}
    </button>
  ) : (
    <article className="sport-banner" aria-label={title}>{content}</article>
  );
}
