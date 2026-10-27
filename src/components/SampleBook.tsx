import Image from "next/image";

export function SampleBook({
  variant = "family",
}: {
  variant?: "family" | "travel";
}) {
  return (
    <div className="sample-book" aria-label="Illustrative photo album spread">
      <div className="sample-photo">
        <Image
          src={
            variant === "family" ? "/images/family.webp" : "/images/coast.webp"
          }
          alt={
            variant === "family"
              ? "A mother and child sharing a laugh in a garden"
              : "A traveller looking over the sea"
          }
          fill
          sizes="(max-width: 767px) 42vw, 300px"
          className="object-cover"
        />
      </div>
      <div className="sample-page">
        <span className="text-berry text-3xl" aria-hidden="true">
          ♡
        </span>
        <p>
          {variant === "family" ? (
            <>
              The days
              <br />
              we’ll wish
              <br />
              we could
              <br />
              <em>do twice.</em>
            </>
          ) : (
            <>
              A little
              <br />
              further.
              <br />A little
              <br />
              <em>closer.</em>
            </>
          )}
        </p>
        <span className="book-caption">
          {variant === "family" ? "OUR LITTLE LIFE" : "SOMEWHERE WITH YOU"}
        </span>
      </div>
    </div>
  );
}
